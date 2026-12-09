/**
 * Forwards an authenticated gateway request to the approved provider.
 *
 * Order of checks: key and access, route allowlist, rate limits, model restriction, then the
 * upstream call. The company credential is decrypted only here, used for the single upstream
 * request, and never returned: provider error text that could mention it is replaced, and
 * buffered responses are scanned for it before being sent.
 */
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type { Request, Response } from 'express';
import type { AppDeps } from '../../appDeps.js';
import { AppError } from '../../shared/errors.js';
import { logger } from '../../shared/logger.js';
import { extractUsage, findRoute, type TokenUsage } from '../../providers/gatewayProviders.js';
import { ResourceModel } from '../resources/resource.model.js';
import { UsageRecordModel, type UsageOutcome } from '../usage/usageRecord.model.js';
import { getCurrentSecret } from '../vault/vault.service.js';
import { VirtualKeyModel } from './virtualKey.model.js';
import { authenticateVirtualKey, extractVirtualKey, type GatewayContext } from './gatewayAuth.js';

const UPSTREAM_TIMEOUT_MS = 120_000;
const DAY_SECONDS = 86_400;
const normalizeModel = (model: string) => model.replace(/^models\//, '');

interface Outcome {
  statusCode: number;
  outcome: UsageOutcome;
  model?: string | undefined;
  usage?: TokenUsage | null | undefined;
}

async function recordUsage(
  context: GatewayContext,
  route: string,
  startedAt: number,
  result: Outcome,
) {
  const { key, resource } = context;
  await Promise.all([
    UsageRecordModel.create({
      organizationId: key.organizationId,
      userId: key.userId,
      resourceId: resource._id,
      virtualKeyId: key._id,
      route,
      model: result.model?.slice(0, 100),
      statusCode: result.statusCode,
      outcome: result.outcome,
      durationMs: Date.now() - startedAt,
      promptTokens: result.usage?.promptTokens ?? undefined,
      completionTokens: result.usage?.completionTokens ?? undefined,
      totalTokens: result.usage?.totalTokens ?? undefined,
    }),
    VirtualKeyModel.updateOne({ _id: key._id }, { lastUsedAt: new Date() }),
  ]).catch((error: unknown) => logger.error({ err: error }, 'Failed to record gateway usage'));
}

/** Applies the per-minute and per-day limits stored on the grant (or the resource defaults). */
async function enforceRateLimits(context: GatewayContext, deps: AppDeps, res: Response) {
  const limits = context.grant.usageLimits ?? context.resource.gateway;
  const identity = context.key.userId.toString();
  const resourceId = context.resource._id.toString();
  try {
    const perMinute = await deps.rateLimiter.hit(
      `gw:m:${identity}:${resourceId}`,
      limits.requestsPerMinute,
      60,
    );
    if (!perMinute.allowed) {
      res.setHeader('Retry-After', String(perMinute.retryAfterSeconds));
      return new AppError(
        429,
        'RATE_LIMITED',
        `Rate limit of ${limits.requestsPerMinute} requests per minute reached.`,
      );
    }
    const perDay = await deps.rateLimiter.hit(
      `gw:d:${identity}:${resourceId}`,
      limits.dailyRequestLimit,
      DAY_SECONDS,
    );
    if (!perDay.allowed) {
      res.setHeader('Retry-After', String(perDay.retryAfterSeconds));
      return new AppError(
        429,
        'RATE_LIMITED',
        `Daily limit of ${limits.dailyRequestLimit} requests reached.`,
      );
    }
    return null;
  } catch (error) {
    // Failing open would let usage bypass the limits, so the gateway refuses instead.
    logger.error({ err: error }, 'Gateway rate limiter unavailable');
    return new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'The gateway is temporarily unavailable. Try again shortly.',
    );
  }
}

const redact = (text: string, secret: string) =>
  secret ? text.split(secret).join('[redacted]') : text;

/** Scans server-sent-event chunks for the `usage` object without altering the stream. */
function createUsageTap(onUsage: (usage: TokenUsage) => void) {
  let pending = '';
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      pending += chunk.toString('utf8');
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:') || !line.includes('"usage"')) continue;
        try {
          const usage = extractUsage(JSON.parse(line.slice(5)));
          if (usage?.totalTokens != null) onUsage(usage);
        } catch {
          // A malformed chunk is the provider's problem, not ours: pass it through untouched.
        }
      }
      callback(null, chunk);
    },
  });
}

export async function handleGatewayRequest(
  req: Request,
  res: Response,
  deps: AppDeps,
): Promise<void> {
  const startedAt = Date.now();
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Request-Id', String(req.id));

  const context = await authenticateVirtualKey(extractVirtualKey(req));
  const { provider, resource } = context;
  const routePath = req.path.replace(/\/+$/, '') || '/';
  const route = findRoute(provider, req.method, routePath);
  if (!route)
    throw new AppError(
      404,
      'NOT_FOUND',
      `${provider.label} route ${req.method} ${routePath} is not available through the gateway.`,
    );

  const body: unknown = req.body;
  if (
    route.method === 'POST' &&
    (typeof body !== 'object' || body === null || Array.isArray(body))
  ) {
    throw new AppError(400, 'BAD_REQUEST', 'The request body must be a JSON object.');
  }
  const requestedModel =
    typeof (body as { model?: unknown } | undefined)?.model === 'string'
      ? (body as { model: string }).model
      : undefined;

  const limited = await enforceRateLimits(context, deps, res);
  if (limited) {
    await recordUsage(context, routePath, startedAt, {
      statusCode: limited.status,
      outcome: 'rate_limited',
      model: requestedModel,
    });
    throw limited;
  }

  const allowedModels = resource.gateway.allowedModels.map(normalizeModel);
  if (
    route.method === 'POST' &&
    allowedModels.length > 0 &&
    !(requestedModel && allowedModels.includes(normalizeModel(requestedModel)))
  ) {
    await recordUsage(context, routePath, startedAt, {
      statusCode: 403,
      outcome: 'denied',
      model: requestedModel,
    });
    throw new AppError(
      403,
      'FORBIDDEN',
      `This model is not allowed for this resource. Allowed: ${resource.gateway.allowedModels.join(', ')}.`,
    );
  }

  const credential = await getCurrentSecret(resource.organizationId, resource._id);
  if (!credential)
    throw new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'This resource is not set up yet. Contact your admin.',
    );

  const finish = async (result: Outcome) =>
    recordUsage(context, routePath, startedAt, { model: requestedModel, ...result });

  // Fixed provider base URL + allowlisted path: the client cannot influence the destination.
  const upstreamUrl = `${provider.baseUrl}${route.path}`;
  const abortOnClientClose = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortOnClientClose.abort();
  });

  let upstream: globalThis.Response;
  try {
    upstream = await deps.fetchImpl(upstreamUrl, {
      method: route.method,
      headers: {
        Authorization: `Bearer ${credential.secret}`,
        'Content-Type': 'application/json',
        Accept: req.get('accept')?.includes('text/event-stream')
          ? 'text/event-stream'
          : 'application/json',
      },
      body: route.method === 'POST' ? JSON.stringify(body) : null,
      signal: AbortSignal.any([
        abortOnClientClose.signal,
        AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      ]),
      redirect: 'manual',
    });
  } catch (error) {
    if (abortOnClientClose.signal.aborted) return;
    const timedOut = (error as { name?: string }).name === 'TimeoutError';
    await finish({ statusCode: timedOut ? 504 : 502, outcome: 'upstream_error' });
    throw new AppError(
      timedOut ? 504 : 502,
      timedOut ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_ERROR',
      timedOut
        ? `${provider.label} took too long to respond.`
        : `Could not reach ${provider.label}.`,
    );
  }

  const contentType = upstream.headers.get('content-type') ?? '';

  if (upstream.ok && contentType.includes('text/event-stream') && upstream.body) {
    res.status(upstream.status);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('X-Accel-Buffering', 'no');
    let usage: TokenUsage | null = null;
    try {
      await pipeline(
        Readable.fromWeb(upstream.body as unknown as WebReadableStream),
        createUsageTap((found) => (usage = found)),
        res,
      );
      await finish({ statusCode: upstream.status, outcome: 'ok', usage });
    } catch {
      await finish({ statusCode: upstream.status, outcome: 'upstream_error', usage });
    }
    return;
  }

  const text = redact(await upstream.text(), credential.secret);

  if (!upstream.ok) {
    if (provider.isCredentialFailure(upstream.status, text)) {
      logger.error(
        { resourceId: resource._id.toString(), provider: provider.id },
        'Provider rejected the company credential',
      );
      await ResourceModel.updateOne({ _id: resource._id }, { credentialRejectedAt: new Date() });
      await finish({ statusCode: 502, outcome: 'upstream_error' });
      throw new AppError(
        502,
        'UPSTREAM_ERROR',
        'The provider rejected the company credential. Tell your admin.',
      );
    }
    if (upstream.status === 429) {
      const retryAfter = upstream.headers.get('retry-after');
      if (retryAfter) res.setHeader('Retry-After', retryAfter);
      await finish({ statusCode: 429, outcome: 'upstream_error' });
      throw new AppError(
        429,
        'RATE_LIMITED',
        `${provider.label} is rate limiting the company account. Try again shortly.`,
      );
    }
    if (upstream.status >= 500 || upstream.status < 400) {
      await finish({ statusCode: 502, outcome: 'upstream_error' });
      throw new AppError(
        502,
        'UPSTREAM_ERROR',
        `${provider.label} is having problems (status ${upstream.status}). Try again shortly.`,
      );
    }
    // Other 4xx responses describe a problem with the caller's own request, so they are passed on.
    await finish({ statusCode: upstream.status, outcome: 'upstream_error' });
    res
      .status(upstream.status)
      .type(contentType || 'application/json')
      .send(text);
    return;
  }

  let usage: TokenUsage | null = null;
  try {
    usage = extractUsage(JSON.parse(text));
  } catch {
    // Not JSON (unexpected): forward as is without usage numbers.
  }
  await finish({ statusCode: upstream.status, outcome: 'ok', usage });
  res
    .status(upstream.status)
    .type(contentType || 'application/json')
    .send(text);
}
