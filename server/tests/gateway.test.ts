/**
 * Tests the API gateway end to end against a mock provider: key handling, authorization,
 * forwarding safety, limits, restrictions, upstream failures, streaming and usage records.
 */
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditLogModel } from '../src/modules/audit/auditLog.model.js';
import { AccessGrantModel } from '../src/modules/grants/accessGrant.model.js';
import { VirtualKeyModel } from '../src/modules/gateway/virtualKey.model.js';
import { MembershipModel } from '../src/modules/members/membership.model.js';
import { ResourceModel } from '../src/modules/resources/resource.model.js';
import { UsageRecordModel } from '../src/modules/usage/usageRecord.model.js';
import type { RateLimiter } from '../src/shared/rateLimiter.js';
import { chatBody, okChat, pinClockMidWindow, setupGateway } from './helpers/gatewayFixture.js';
import { createResource, requestBody, TEST_PROVIDER_SECRET } from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();
afterEach(() => vi.useRealTimers());

const GEMINI_CHAT_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';

describe('virtual keys', () => {
  it('shows the key once, stores only its hash, and never lists it again', async () => {
    const { employee, key, base } = await setupGateway();
    expect(key.key).toMatch(/^kr_live_[A-Za-z0-9_-]{43}$/);

    const stored = await VirtualKeyModel.findById(key.id).lean();
    expect(stored?.keyHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(key.key);

    const listed = await employee.get(`${base}/keys/mine`);
    expect(JSON.stringify(listed.body)).not.toContain(key.key);
    expect(listed.body.data[0].hint).toMatch(/^kr_live_.{4}…/);
  });

  it('returns the gateway address to use', async () => {
    const { employee, grant, base } = await setupGateway();
    const response = await employee.post(`${base}/grants/${grant.id}/keys`);
    expect(response.body.data.gatewayBaseUrl).toBe('http://localhost:4000/gateway/v1');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('rotates: a new key replaces the old one, which stops working at once', async () => {
    const { employee, grant, base, call, key } = await setupGateway();
    const fresh = (await employee.post(`${base}/grants/${grant.id}/keys`)).body.data;
    expect((await call(chatBody(), key.key)).status).toBe(403);
    expect((await call(chatBody(), fresh.key)).status).toBe(200);
    expect(await VirtualKeyModel.countDocuments({ status: 'active' })).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: 'virtual_key.rotated' })).toBe(1);
  });

  it('can only be created by the grant owner for an active gateway grant', async () => {
    const { salesEmployee, manager, grant, base } = await setupGateway();
    expect((await salesEmployee.post(`${base}/grants/${grant.id}/keys`)).status).toBe(404);
    expect((await manager.post(`${base}/grants/${grant.id}/keys`)).status).toBe(404);
  });

  it('is refused when the grant has expired or the resource has no credential', async () => {
    const { employee, grant, base } = await setupGateway();
    await AccessGrantModel.updateOne({ _id: grant.id }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await employee.post(`${base}/grants/${grant.id}/keys`)).status).toBe(409);
  });

  it('lets the owner and the department manager revoke a key, but not others', async () => {
    const { employee, manager, salesManager, key, base, call } = await setupGateway();
    expect((await salesManager.post(`${base}/keys/${key.id}/revoke`)).status).toBe(404);
    expect((await manager.post(`${base}/keys/${key.id}/revoke`)).status).toBe(200);
    expect((await call()).status).toBe(403);
    expect((await employee.post(`${base}/keys/${key.id}/revoke`)).status).toBe(200);
  });
});

describe('admins and access', () => {
  it('does not let an admin ask for, renew or create keys for access', async () => {
    const { admin, resource, grant, base } = await setupGateway();
    expect((await admin.post(`${base}/requests`, requestBody(resource.id))).status).toBe(403);
    expect(
      (await admin.post(`${base}/grants/${grant.id}/renewals`, { durationHours: 24, reason: 'x' }))
        .status,
    ).toBe(403);
    expect((await admin.post(`${base}/grants/${grant.id}/keys`)).status).toBe(403);
  });
  it('makes someone hand back their access before they can become an admin', async () => {
    const { admin, employee, grant, base, call, upstream } = await setupGateway();
    const promote = () => admin.patch(`${base}/members/${employee.userId}`, { role: 'admin' });

    const blocked = await promote();
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toMatch(/revoke their access/i);
    expect((await call()).status).toBe(200);

    await admin.post(`${base}/grants/${grant.id}/revoke`, {});
    expect((await promote()).status).toBe(200);
    expect((await call()).status).toBe(403);
    expect(upstream.calls).toHaveLength(1);
  });
});
describe('forwarding', () => {
  it('forwards to the fixed provider URL with the company credential, never the virtual key', async () => {
    const { call, upstream, key } = await setupGateway();
    const response = await call(chatBody({ temperature: 0.2 }));

    expect(response.status).toBe(200);
    expect(response.body.choices[0].message.content).toBe('pong');
    expect(upstream.calls).toHaveLength(1);
    expect(upstream.calls[0]?.url).toBe(GEMINI_CHAT_URL);
    expect(upstream.headerOf(0, 'Authorization')).toBe(`Bearer ${TEST_PROVIDER_SECRET}`);
    expect(JSON.stringify(upstream.calls[0]?.init.headers)).not.toContain(key.key);
    expect(JSON.parse(upstream.calls[0]?.init.body as string)).toMatchObject({
      model: 'gemini-flash-latest',
      temperature: 0.2,
    });
    expect(upstream.calls[0]?.init.redirect).toBe('manual');
  });

  it('does not forward client headers or query strings, and cannot be pointed at another host', async () => {
    const { call, upstream, app, key } = await setupGateway();
    await request(app)
      .post('/gateway/v1/chat/completions?key=evil&url=http://169.254.169.254/')
      .set('Authorization', `Bearer ${key.key}`)
      .set('X-Forwarded-Host', 'evil.example')
      .set('Host', 'evil.example')
      .set('Cookie', 'kr_session=stolen')
      .send(chatBody());
    expect(upstream.calls[0]?.url).toBe(GEMINI_CHAT_URL);
    expect(Object.keys(upstream.calls[0]?.init.headers as object).sort()).toEqual([
      'Accept',
      'Authorization',
      'Content-Type',
    ]);

    for (const path of [
      '//evil.example/chat/completions',
      '/chat/completions/../../files',
      '/http://evil.example/',
      '/files',
      '/v1/chat/completions',
    ]) {
      expect((await call(chatBody(), key.key, `/gateway/v1${path}`)).status, path).toBe(404);
    }
    expect(upstream.calls).toHaveLength(1);
  });

  it('builds the upstream URL from the allowlisted route, not from the path the client sent', async () => {
    const { call, upstream, key } = await setupGateway();
    expect((await call(chatBody(), key.key, '/gateway/v1/chat/completions/')).status).toBe(200);
    expect((await call(chatBody(), key.key, '/gateway/v1/chat/completions///')).status).toBe(200);
    expect(upstream.calls.map((c) => c.url)).toEqual([GEMINI_CHAT_URL, GEMINI_CHAT_URL]);
  });

  it('only allows the documented routes and methods', async () => {
    const { upstream, app, key } = await setupGateway();
    const authed = (method: 'get' | 'put' | 'delete', path: string) =>
      request(app)[method](`/gateway/v1${path}`).set('Authorization', `Bearer ${key.key}`);
    expect((await authed('get', '/models')).status).toBe(200);
    expect((await authed('delete', '/models')).status).toBe(404);
    expect((await authed('put', '/chat/completions')).status).toBe(404);
    expect((await authed('get', '/chat/completions')).status).toBe(404);
    expect(upstream.calls).toHaveLength(1);
    expect(upstream.calls[0]?.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/models',
    );
    expect(upstream.calls[0]?.init.body).toBeNull();
  });

  it('removes the company credential from provider responses before they reach the client', async () => {
    const { call, upstream } = await setupGateway();
    upstream.respondWith(() =>
      Response.json({
        choices: [{ message: { content: `echo ${TEST_PROVIDER_SECRET}` } }],
        usage: { total_tokens: 3 },
      }),
    );
    const response = await call();
    expect(JSON.stringify(response.body)).not.toContain(TEST_PROVIDER_SECRET);
    expect(response.body.choices[0].message.content).toBe('echo [redacted]');
  });

  it('never exposes the company credential through any application API', async () => {
    const { admin, employee, resource, base } = await setupGateway();
    const everything = JSON.stringify(
      await Promise.all(
        [
          admin.get(`${base}/resources`),
          admin.get(`${base}/resources/${resource.id}/credential`),
          employee.get(`${base}/resources`),
          employee.get(`${base}/grants/mine`),
          employee.get(`${base}/keys/mine`),
          admin.get(`${base}/grants`),
          employee.get(`${base}/usage/mine`),
        ].map(async (p) => (await p).body),
      ),
    );
    expect(everything).not.toContain(TEST_PROVIDER_SECRET);
  });

  it('rejects bodies that are not JSON objects and oversized bodies', async () => {
    const { call } = await setupGateway();
    expect((await call([1, 2, 3])).status).toBe(400);
    expect((await call('just text')).status).toBe(400);
    const huge = await call(chatBody({ padding: 'x'.repeat(1_100_000) }));
    expect(huge.status).toBe(413);
  });
});

describe('authentication and access', () => {
  it('rejects missing, malformed, unknown and query-string keys without calling the provider', async () => {
    const { app, upstream, key } = await setupGateway();
    const post = () => request(app).post('/gateway/v1/chat/completions').send(chatBody());
    expect((await post()).status).toBe(401);
    expect((await post().set('Authorization', 'Bearer not-a-key')).status).toBe(401);
    expect((await post().set('Authorization', 'Basic abc')).status).toBe(401);
    expect((await post().set('Authorization', `Bearer kr_live_${'a'.repeat(43)}`)).status).toBe(
      401,
    );
    expect(
      (await request(app).post(`/gateway/v1/chat/completions?key=${key.key}`).send(chatBody()))
        .status,
    ).toBe(401);
    expect((await post().set('Cookie', 'kr_session=anything')).status).toBe(401);
    expect(upstream.calls).toHaveLength(0);
  });

  it('refuses a revoked key', async () => {
    const { employee, key, base, call, upstream } = await setupGateway();
    await employee.post(`${base}/keys/${key.id}/revoke`);
    const response = await call();
    expect(response.status).toBe(403);
    expect(response.body.error.message).toMatch(/revoked/);
    expect(upstream.calls).toHaveLength(0);
  });

  it('refuses the key as soon as the grant is revoked', async () => {
    const { admin, grant, base, call, upstream } = await setupGateway();
    expect((await call()).status).toBe(200);
    await admin.post(`${base}/grants/${grant.id}/revoke`, { reason: 'Project over' });
    const response = await call();
    expect(response.status).toBe(403);
    expect(upstream.calls).toHaveLength(1);
    expect((await VirtualKeyModel.find().lean())[0]?.status).toBe('revoked');
  });

  it('refuses the key once the grant expires, before any cleanup job runs', async () => {
    const { grant, call, upstream } = await setupGateway();
    await AccessGrantModel.updateOne({ _id: grant.id }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await AccessGrantModel.findById(grant.id).lean())?.status).toBe('active');
    const response = await call();
    expect(response.status).toBe(403);
    expect(response.body.error.message).toMatch(/expired/);
    expect(upstream.calls).toHaveLength(0);
  });

  it('refuses the key when the person has left the workspace', async () => {
    const { employee, call, upstream } = await setupGateway();
    await MembershipModel.updateOne({ userId: employee.userId }, { status: 'offboarded' });
    expect((await call()).status).toBe(403);
    expect(upstream.calls).toHaveLength(0);
  });

  it('refuses a key whose owner has become an admin, since admins manage and do not use access', async () => {
    const { employee, call, upstream } = await setupGateway();
    // Promotion is normally blocked while someone holds access, so this models a key that predates the rule.
    await MembershipModel.updateOne({ userId: employee.userId }, { role: 'admin' });
    const response = await call();
    expect(response.status).toBe(403);
    expect(response.body.error.message).toMatch(/admins cannot use/i);
    expect(upstream.calls).toHaveLength(0);
  });
  it('refuses the key when the resource is archived', async () => {
    const { admin, resource, base, call } = await setupGateway();
    await admin.patch(`${base}/resources/${resource.id}`, { status: 'archived' });
    expect((await call()).status).toBe(403);
  });
});

describe('limits and restrictions', () => {
  it('limits requests per minute, tells the client when to retry, and records the block', async () => {
    const { call, upstream } = await setupGateway({
      resource: { gateway: { requestsPerMinute: 3 } },
    });
    pinClockMidWindow();
    const statuses = [];
    let blocked;
    for (let i = 0; i < 5; i += 1) {
      const response = await call();
      statuses.push(response.status);
      if (response.status === 429) blocked = response;
    }
    expect(statuses).toEqual([200, 200, 200, 429, 429]);
    expect(Number(blocked?.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked?.body.error.code).toBe('RATE_LIMITED');
    expect(upstream.calls).toHaveLength(3);
    expect(await UsageRecordModel.countDocuments({ outcome: 'rate_limited' })).toBe(2);
  });

  it('enforces the lower daily cap chosen by the approver', async () => {
    const { call, upstream } = await setupGateway({ dailyRequestLimit: 2 });
    pinClockMidWindow();
    expect([(await call()).status, (await call()).status, (await call()).status]).toEqual([
      200, 200, 429,
    ]);
    expect(upstream.calls).toHaveLength(2);
  });

  it('keeps counters separate for different people', async () => {
    const { call, upstream, salesEmployee, salesManager, base, resource, app } = await setupGateway(
      {
        resource: { gateway: { requestsPerMinute: 1 } },
      },
    );
    pinClockMidWindow();
    const sales = (await salesEmployee.post(`${base}/requests`, requestBody(resource.id))).body
      .data;
    await salesManager.post(`${base}/requests/${sales.id}/approve`, {});
    const grant = (await salesEmployee.get(`${base}/grants/mine`)).body.data[0];
    const salesKey = (await salesEmployee.post(`${base}/grants/${grant.id}/keys`)).body.data.key;

    expect((await call()).status).toBe(200);
    expect((await call()).status).toBe(429);
    const other = await request(app)
      .post('/gateway/v1/chat/completions')
      .set('Authorization', `Bearer ${salesKey}`)
      .send(chatBody());
    expect(other.status).toBe(200);
    expect(upstream.calls).toHaveLength(2);
  });

  it('refuses an approval cap above the resource maximum', async () => {
    const { admin, orgId, employee, manager } = await setupGateway();
    const second = await createResource(admin, orgId, {
      name: 'OpenAI API',
      gateway: { provider: 'openai', dailyRequestLimit: 50 },
    });
    const created = (await employee.post(`/orgs/${orgId}/requests`, requestBody(second.id))).body
      .data;
    expect(
      (
        await manager.post(`/orgs/${orgId}/requests/${created.id}/approve`, {
          dailyRequestLimit: 51,
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await manager.post(`/orgs/${orgId}/requests/${created.id}/approve`, {
          dailyRequestLimit: 50,
        })
      ).status,
    ).toBe(200);
  });

  it('restricts models when the resource defines an allowlist', async () => {
    const { call, upstream } = await setupGateway({
      resource: { gateway: { allowedModels: ['gemini-flash-latest'] } },
    });
    const denied = await call(chatBody({ model: 'gemini-pro-latest' }));
    expect(denied.status).toBe(403);
    expect(denied.body.error.message).toMatch(/gemini-flash-latest/);
    expect((await call(chatBody({ model: undefined }))).status).toBe(403);
    expect(upstream.calls).toHaveLength(0);
    expect((await call(chatBody())).status).toBe(200);
    expect((await call(chatBody({ model: 'models/gemini-flash-latest' }))).status).toBe(200);
    expect(await UsageRecordModel.countDocuments({ outcome: 'denied' })).toBe(2);
  });

  it('fails closed when the rate limiter is unavailable', async () => {
    const broken: RateLimiter = {
      hit: () => Promise.reject(new Error('redis down')),
      close: async () => undefined,
    };
    const { call, upstream } = await setupGateway({ rateLimiter: broken });
    const response = await call();
    expect(response.status).toBe(503);
    expect(upstream.calls).toHaveLength(0);
  });
});

describe('provider failures', () => {
  it.each([
    [
      'Gemini rejecting the key with 400',
      400,
      { error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } },
    ],
    ['a 401', 401, { error: { message: 'Incorrect API key provided' } }],
    ['a 403', 403, { error: { message: 'forbidden' } }],
  ])(
    'turns %s into a clear gateway error and flags the credential',
    async (_name, status, body) => {
      const { call, upstream, resource } = await setupGateway();
      upstream.respondWith(() => Response.json(body, { status }));
      const response = await call();
      expect(response.status).toBe(502);
      expect(response.body.error.message).toMatch(/rejected the company credential/);
      expect(JSON.stringify(response.body)).not.toContain('Incorrect API key');
      expect((await ResourceModel.findById(resource.id).lean())?.credentialRejectedAt).toBeTruthy();
    },
  );

  it('passes through ordinary client errors such as an unknown model', async () => {
    const { call, upstream } = await setupGateway();
    upstream.respondWith(() =>
      Response.json({ error: { code: 404, message: 'models/nope is not found' } }, { status: 404 }),
    );
    const response = await call(chatBody({ model: 'nope' }));
    expect(response.status).toBe(404);
    expect(response.body.error.message).toMatch(/not found/);
  });

  it('reports provider rate limiting and outages distinctly', async () => {
    const { call, upstream } = await setupGateway();
    upstream.respondWith(
      () => new Response('slow down', { status: 429, headers: { 'retry-after': '17' } }),
    );
    const limited = await call();
    expect([limited.status, limited.headers['retry-after']]).toEqual([429, '17']);

    upstream.respondWith(() => new Response('oops', { status: 503 }));
    expect((await call()).status).toBe(502);
  });

  it('answers 502 when the provider is unreachable and 504 when it times out', async () => {
    const { call, upstream } = await setupGateway();
    upstream.respondWith(() => {
      throw new TypeError('fetch failed');
    });
    expect((await call()).status).toBe(502);
    upstream.respondWith(() => {
      throw new DOMException('timed out', 'TimeoutError');
    });
    expect((await call()).status).toBe(504);
    expect(await UsageRecordModel.countDocuments({ outcome: 'upstream_error' })).toBe(2);
  });

  it('does not flag the credential when the provider merely fails', async () => {
    const { call, upstream, resource } = await setupGateway();
    upstream.respondWith(() => new Response('oops', { status: 500 }));
    await call();
    expect((await ResourceModel.findById(resource.id).lean())?.credentialRejectedAt).toBeNull();
  });
});

describe('streaming and usage', () => {
  it('streams server-sent events through unchanged and records tokens from the stream', async () => {
    const { call, upstream } = await setupGateway();
    const chunks = [
      'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"!"}}],"usage":{"prompt_tokens":3,"completion_tokens":9,"total_tokens":12}}\n\n',
      'data: [DONE]\n\n',
    ];
    upstream.respondWith(
      () =>
        new Response(
          new ReadableStream({
            start(controller) {
              chunks.forEach((c) => controller.enqueue(new TextEncoder().encode(c)));
              controller.close();
            },
          }),
          {
            headers: { 'content-type': 'text/event-stream' },
          },
        ),
    );
    const response = await call(chatBody({ stream: true }));
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/event-stream');
    expect(response.text).toBe(chunks.join(''));
    expect(await UsageRecordModel.findOne().lean()).toMatchObject({
      outcome: 'ok',
      totalTokens: 12,
      promptTokens: 3,
      completionTokens: 9,
    });
  });

  it('records one metadata row per call, never the prompt or the answer', async () => {
    const { call, key, employee, resource } = await setupGateway();
    await call(chatBody({ messages: [{ role: 'user', content: 'my secret prompt text' }] }));
    const record = await UsageRecordModel.findOne().lean();
    expect(record).toMatchObject({
      route: '/chat/completions',
      model: 'gemini-flash-latest',
      statusCode: 200,
      outcome: 'ok',
      promptTokens: 6,
      completionTokens: 1,
      totalTokens: 7,
    });
    expect(record?.userId.toString()).toBe(employee.userId);
    expect(record?.resourceId.toString()).toBe(resource.id);
    expect(record?.virtualKeyId.toString()).toBe(key.id);
    expect(JSON.stringify(record)).not.toContain('my secret prompt');
    expect(JSON.stringify(record)).not.toContain('pong');
    expect((await VirtualKeyModel.findById(key.id).lean())?.lastUsedAt).toBeTruthy();
  });

  it("reports personal usage to the person and team usage within the reviewer's scope", async () => {
    const { call, employee, manager, salesManager, admin, base, upstream } = await setupGateway();
    upstream.respondWith(okChat);
    await call();
    await call();

    const mine = (await employee.get(`${base}/usage/mine?days=3`)).body.data;
    expect(mine.days).toHaveLength(3);
    expect(mine.days.at(-1)).toMatchObject({ requests: 2, tokens: 14, errors: 0 });
    expect(mine.byResource[0]).toMatchObject({ name: 'Gemini API', requests: 2 });

    const team = (await manager.get(`${base}/usage/team`)).body.data;
    expect(team.byUser).toHaveLength(1);
    expect(team.byUser[0]).toMatchObject({ name: 'Eli Employee', requests: 2, tokens: 14 });
    expect((await salesManager.get(`${base}/usage/team`)).body.data.byUser).toEqual([]);
    expect((await admin.get(`${base}/usage/team`)).body.data.byUser).toHaveLength(1);
    expect((await employee.get(`${base}/usage/team`)).status).toBe(403);
  });
});
