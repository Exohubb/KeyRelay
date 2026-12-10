/**
 * Adversarial tests: inputs and requests an attacker would try. Each test asserts the attack
 * fails safely, not just that a particular status code appears.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { MemoryRateLimiter } from '../src/shared/rateLimiter.js';
import { createResource, createTeam, requestBody, TestClient } from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();
const app = createApp({
  authAttemptLimit: 1000,
  requestsPerMinute: 100_000,
  deps: { rateLimiter: new MemoryRateLimiter() },
});

describe('NoSQL operator injection', () => {
  it('cannot sign in without a password by sending query operators', async () => {
    await TestClient.signUp(app, 'Ada', 'ada@acme.test', 'correct-horse-battery');
    for (const body of [
      { email: { $ne: null }, password: { $ne: null } },
      { email: 'ada@acme.test', password: { $gt: '' } },
      { email: { $regex: '.*' }, password: 'correct-horse-battery' },
    ]) {
      const response = await request(app).post('/api/v1/auth/login').send(body);
      expect([401, 422], JSON.stringify(body)).toContain(response.status);
      expect(response.headers['set-cookie']).toBeUndefined();
    }
  });

  it('cannot register or probe accounts with operator payloads', async () => {
    const response = await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Eve', email: { $ne: '' }, password: 'long-enough-password' });
    expect(response.status).toBe(422);
    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('does not apply MongoDB operators sent in query strings: they behave as if no filter was given', async () => {
    const { admin, orgId } = await createTeam(app);
    await createResource(admin, orgId);
    const base = `/orgs/${orgId}`;
    const names = (response: { body: { data: { role?: string; name?: string }[] } }) =>
      response.body.data.map((m) => m.name);

    // If the operator were applied, each of these would return a visibly different result.
    const plainMembers = await admin.get(`${base}/members`);
    const noAdmins = await admin.get(`${base}/members?role[$ne]=admin`);
    expect(noAdmins.status).toBe(200);
    expect(names(noAdmins)).toEqual(names(plainMembers));
    expect(noAdmins.body.data.some((m: { role: string }) => m.role === 'admin')).toBe(true);

    const nothing = await admin.get(`${base}/members?search[$regex]=^zzzz-no-match`);
    expect(names(nothing)).toEqual(names(plainMembers));

    const notAi = await admin.get(`${base}/resources?category[$ne]=ai`);
    expect(notAi.body.data.map((r: { name: string }) => r.name)).toEqual(['Gemini API']);

    const plainAudit = await admin.get(`${base}/audit`);
    const notByAdmin = await admin.get(`${base}/audit?actorId[$ne]=${admin.userId}`);
    expect(notByAdmin.body.meta.total).toBe(plainAudit.body.meta.total);
  });

  it('rejects MongoDB operators sent as values in request bodies and for ids', async () => {
    const { admin, employee, orgId } = await createTeam(app);
    const base = `/orgs/${orgId}`;
    expect((await employee.post(`${base}/requests`, requestBody('x'.repeat(24)))).status).toBe(422);
    expect(
      (
        await employee.post(`${base}/requests`, {
          ...requestBody('000000000000000000000000'),
          resourceId: { $ne: null },
        })
      ).status,
    ).toBe(422);
    expect(
      (await admin.patch(`${base}/members/${admin.userId}`, { role: { $ne: 'x' } })).status,
    ).toBe(422);
    expect((await admin.post(`${base}/departments`, { name: { $gt: '' } })).status).toBe(422);
    expect(
      (await admin.get(`${base}/members/${encodeURIComponent('{"$ne":null}')}`)).status,
    ).toBeGreaterThanOrEqual(400);
  });

  it('escapes regular-expression characters in search so they match literally', async () => {
    const { admin, orgId } = await createTeam(app);
    const members = await admin.get(`/orgs/${orgId}/members?search=${encodeURIComponent('.*')}`);
    expect(members.status).toBe(200);
    expect(members.body.data).toEqual([]);
    const catastrophic = await admin.get(
      `/orgs/${orgId}/members?search=${encodeURIComponent('(a+)+$')}`,
    );
    expect(catastrophic.status).toBe(200);
    expect(catastrophic.body.data).toEqual([]);
  });
});

describe('mass assignment and privilege escalation', () => {
  it('ignores attempts to set role, organization or ownership fields in request bodies', async () => {
    const { admin, orgId, employee, salesEmployee } = await createTeam(app);
    const base = `/orgs/${orgId}`;
    const resource = await createResource(admin, orgId);

    const attempt = await employee.post(`${base}/requests`, {
      ...requestBody(resource.id),
      status: 'approved',
      isOpen: false,
      requesterId: salesEmployee.userId,
      organizationId: '000000000000000000000000',
      decision: { decidedBy: employee.userId, automatic: true },
    });
    expect(attempt.status).toBe(201);
    expect(attempt.body.data.status).toBe('pending');
    expect(attempt.body.data.requester.id).toBe(employee.userId);
    expect((await employee.get(`${base}/grants/mine`)).body.data).toEqual([]);

    const promote = await employee.patch(`${base}/members/${employee.userId}`, { role: 'admin' });
    expect(promote.status).toBe(403);
  });

  it('cannot grant itself a role through signup or invitation fields', async () => {
    const response = await request(app).post('/api/v1/auth/signup').send({
      name: 'Eve',
      email: 'eve@evil.test',
      password: 'long-enough-password',
      role: 'admin',
      isAdmin: true,
    });
    expect(response.status).toBe(201);
    expect(JSON.stringify(response.body)).not.toMatch(/admin/);
    const user = await UserModel.findOne({ email: 'eve@evil.test' }).lean();
    expect(Object.keys(user ?? {})).not.toContain('role');
  });

  it("does not let a manager or employee read audit logs or other people's notifications by guessing ids", async () => {
    const { employee, manager, orgId } = await createTeam(app);
    expect((await manager.get(`/orgs/${orgId}/audit`)).status).toBe(403);
    const mine = await employee.get(`/orgs/${orgId}/notifications`);
    expect(mine.status).toBe(200);
    const response = await manager.post(`/orgs/${orgId}/notifications/read`, {
      ids: ['000000000000000000000000'],
    });
    expect(response.status).toBe(204);
  });
});

describe('sessions and cookies', () => {
  it('sets hardened cookie flags and does not leak the session token in JSON', async () => {
    const response = await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Ada', email: 'ada@acme.test', password: 'correct-horse-battery' });
    const cookie = response.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\//);
    const token = /kr_session=([^;]+)/.exec(cookie)?.[1] ?? '';
    expect(token.length).toBeGreaterThan(30);
    expect(JSON.stringify(response.body)).not.toContain(token);
  });

  it('rejects a tampered or truncated session cookie', async () => {
    const client = await TestClient.signUp(app, 'Ada', 'ada@acme.test');
    const real = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ada@acme.test', password: 'correct-horse-battery' });
    const token = /kr_session=([^;]+)/.exec(real.headers['set-cookie']?.[0] ?? '')?.[1] ?? '';
    for (const forged of [
      token.slice(0, -2),
      `${token}x`,
      token.toUpperCase(),
      'a'.repeat(token.length),
      '../etc/passwd',
    ]) {
      const response = await request(app)
        .get('/api/v1/auth/me')
        .set('Cookie', `kr_session=${forged}`);
      expect(response.status, forged).toBe(401);
    }
    expect(client.csrfToken).toBeTruthy();
  });

  it('does not accept a CSRF token from another session', async () => {
    const ada = await TestClient.signUp(app, 'Ada', 'ada@acme.test');
    const bob = await TestClient.signUp(app, 'Bob', 'bob@b.test');
    ada.csrfToken = bob.csrfToken;
    expect((await ada.post('/orgs', { name: 'Acme Labs' })).status).toBe(403);
  });
});

describe('error handling and information leaks', () => {
  it('never exposes stack traces, file paths or database internals in errors', async () => {
    const { admin, orgId } = await createTeam(app);
    const responses = await Promise.all([
      admin.get('/orgs/not-an-id'),
      admin.get(`/orgs/${orgId}/members/zzz`),
      admin.post(`/orgs/${orgId}/resources`, { name: 'x' }),
      request(app)
        .post('/api/v1/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"broken'),
      request(app).get('/api/v1/does/not/exist'),
      request(app).post('/gateway/v1/chat/completions').send({}),
    ]);
    for (const response of responses) {
      const text = JSON.stringify(response.body);
      expect(text).not.toMatch(
        /node_modules|\/home\/|\.ts:|at .*\(|MongoServerError|mongoose|E11000|stack/i,
      );
      expect(response.body.error?.code).toBeTruthy();
    }
  });

  it('gives the same answer for existing and unknown organizations and invitations', async () => {
    const { orgId } = await createTeam(app);
    const outsider = await TestClient.signUp(app, 'Eve', 'eve@evil.test');
    const existing = await outsider.get(`/orgs/${orgId}`);
    const unknown = await outsider.get('/orgs/000000000000000000000000');
    expect([existing.status, unknown.status]).toEqual([404, 404]);
    expect(existing.body).toEqual(unknown.body);
  });

  it('sends security headers on API and gateway responses', async () => {
    for (const path of ['/api/v1/health', '/gateway/v1/models']) {
      const response = await request(app).get(path);
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBeTruthy();
      expect(response.headers['strict-transport-security']).toBeTruthy();
      expect(response.headers['x-powered-by']).toBeUndefined();
    }
  });

  it('only allows the web app origin through CORS and never wildcards credentials', async () => {
    const allowed = await request(app)
      .options('/api/v1/auth/me')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');
    const evil = await request(app).get('/api/v1/health').set('Origin', 'https://evil.example');
    expect(evil.headers['access-control-allow-origin']).not.toBe('https://evil.example');
    expect(evil.headers['access-control-allow-origin']).not.toBe('*');
  });
});

describe('input limits', () => {
  it('rejects absurdly long strings and deeply nested JSON without crashing', async () => {
    const { admin, orgId } = await createTeam(app);
    const long = 'x'.repeat(5000);
    expect((await admin.post(`/orgs/${orgId}/departments`, { name: long })).status).toBe(422);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/signup')
          .send({ name: long, email: 'a@b.test', password: 'long-enough-password' })
      ).status,
    ).toBe(422);
    let nested: unknown = 'leaf';
    for (let i = 0; i < 2000; i += 1) nested = { a: nested };
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: nested, password: nested });
    expect([400, 413, 422]).toContain(response.status);
    expect((await request(app).get('/api/v1/health')).status).toBeLessThan(600);
  });

  it('caps page sizes so one request cannot dump everything', async () => {
    const { admin, orgId } = await createTeam(app);
    expect((await admin.get(`/orgs/${orgId}/members?pageSize=100000`)).status).toBe(422);
    expect((await admin.get(`/orgs/${orgId}/members?page=-1`)).status).toBe(422);
    expect((await admin.get(`/orgs/${orgId}/audit?pageSize=101`)).status).toBe(422);
  });

  it('rejects passwords that are too short or absurdly long (hash-DoS) before hashing', async () => {
    const huge = await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Ada', email: 'ada@acme.test', password: 'p'.repeat(100_000) });
    expect(huge.status).toBe(422);
    const short = await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Ada', email: 'ada@acme.test', password: 'short' });
    expect(short.status).toBe(422);
  });
});
