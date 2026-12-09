/**
 * Test fixtures for the gateway: a mock upstream provider (so tests are deterministic and never
 * touch a real provider), and a ready-made team with an approved grant and a virtual key.
 */
import request from 'supertest';
import { vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { MemoryRateLimiter, type RateLimiter } from '../../src/shared/rateLimiter.js';
import {
  createResource,
  createTeam,
  requestBody,
  type TestResourceOverrides,
} from './testClient.js';

export type Responder = (url: string, init: RequestInit) => Response | Promise<Response>;

export const okChat: Responder = () =>
  Response.json({
    id: 'chatcmpl-test',
    choices: [{ index: 0, message: { role: 'assistant', content: 'pong' } }],
    usage: { prompt_tokens: 6, completion_tokens: 1, total_tokens: 7 },
  });

export function createMockUpstream(initial: Responder = okChat) {
  const calls: { url: string; init: RequestInit }[] = [];
  let responder = initial;
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return responder(String(url), init ?? {});
  }) as typeof fetch;
  return {
    fetchImpl,
    calls,
    respondWith(next: Responder) {
      responder = next;
    },
    headerOf: (index: number, name: string) =>
      (calls[index]?.init.headers as Record<string, string> | undefined)?.[name],
  };
}

export const chatBody = (overrides: Record<string, unknown> = {}) => ({
  model: 'gemini-flash-latest',
  messages: [{ role: 'user', content: 'Reply with exactly: pong' }],
  ...overrides,
});

interface FixtureOptions {
  resource?: TestResourceOverrides;
  /** Lowers the approved daily request cap for this person. */
  dailyRequestLimit?: number;
  rateLimiter?: RateLimiter;
}

export async function setupGateway(options: FixtureOptions = {}) {
  const upstream = createMockUpstream();
  const app = createApp({
    authAttemptLimit: 1000,
    requestsPerMinute: 100_000,
    deps: {
      fetchImpl: upstream.fetchImpl,
      rateLimiter: options.rateLimiter ?? new MemoryRateLimiter(),
    },
  });
  const team = await createTeam(app);
  const resource = await createResource(team.admin, team.orgId, options.resource);
  const base = `/orgs/${team.orgId}`;

  const created = (await team.employee.post(`${base}/requests`, requestBody(resource.id))).body
    .data;
  const approval = await team.manager.post(`${base}/requests/${created.id}/approve`, {
    ...(options.dailyRequestLimit ? { dailyRequestLimit: options.dailyRequestLimit } : {}),
  });
  if (approval.status !== 200) throw new Error(`approval failed: ${JSON.stringify(approval.body)}`);

  const grant = (await team.employee.get(`${base}/grants/mine`)).body.data[0] as { id: string };
  const keyResponse = await team.employee.post(`${base}/grants/${grant.id}/keys`);
  if (keyResponse.status !== 201)
    throw new Error(`key failed: ${JSON.stringify(keyResponse.body)}`);
  const key = keyResponse.body.data as { id: string; key: string };

  const call = (
    body: unknown = chatBody(),
    apiKey: string = key.key,
    path = '/gateway/v1/chat/completions',
  ) =>
    request(app)
      .post(path)
      .set('Authorization', `Bearer ${apiKey}`)
      .send(body as object);

  return { ...team, app, upstream, resource, base, grant, key, call };
}

/**
 * Fixed-window limits reset on the clock boundary, which would make a rate-limit test flaky if it
 * straddled one. This pins `Date` to the middle of the current minute (timers stay real).
 * Call the returned function to restore the real clock.
 */
export function pinClockMidWindow(): () => void {
  const minute = 60_000;
  const middle = Math.floor(Date.now() / minute) * minute + 20_000;
  vi.useFakeTimers({ toFake: ['Date'], now: Math.max(middle, Date.now()) });
  return () => vi.useRealTimers();
}
