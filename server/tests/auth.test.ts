/**
 * Tests authentication: account creation, sign-in, session cookie security, CSRF and rate limiting.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { SessionModel } from '../src/modules/auth/session.model.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { TestClient } from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();
const app = createApp({ authAttemptLimit: 1000, requestsPerMinute: 100_000 });

describe('sign up', () => {
  it('creates an account, stores only a password hash and starts a secure session', async () => {
    const response = await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Grace Hopper', email: 'Grace@Navy.test', password: 'a-long-passphrase' });

    expect(response.status).toBe(201);
    expect(response.body.data.user).toMatchObject({
      name: 'Grace Hopper',
      email: 'grace@navy.test',
    });
    expect(response.body.data.user.passwordHash).toBeUndefined();

    const cookie = response.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toContain('kr_session=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');

    const stored = await UserModel.findOne({ email: 'grace@navy.test' }).lean();
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(stored)).not.toContain('a-long-passphrase');
  });

  it('stores a hash of the session token, not the token itself', async () => {
    const response = await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Alan Turing', email: 'alan@bletchley.test', password: 'a-long-passphrase' });
    const rawToken = /kr_session=([^;]+)/.exec(response.headers['set-cookie']?.[0] ?? '')?.[1];
    const session = await SessionModel.findOne().lean();
    expect(rawToken).toBeTruthy();
    expect(session?.tokenHash).not.toBe(rawToken);
    expect(session?.tokenHash).toHaveLength(64);
  });

  it('rejects a duplicate email with 409', async () => {
    await TestClient.signUp(app, 'First', 'dup@example.test');
    const response = await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'Second', email: 'DUP@example.test', password: 'another-passphrase' });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });

  it('rejects weak or malformed input with field-level details', async () => {
    const response = await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'X', email: 'not-an-email', password: 'short' });
    expect(response.status).toBe(422);
    const paths = response.body.error.details.map((detail: { path: string }) => detail.path);
    expect(paths).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });
});

describe('sign in', () => {
  it('signs in with correct credentials', async () => {
    await TestClient.signUp(app, 'Ada', 'ada@example.test', 'correct-horse-battery');
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ada@example.test', password: 'correct-horse-battery' });
    expect(response.status).toBe(200);
    expect(response.body.data.csrfToken).toBeTruthy();
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    await TestClient.signUp(app, 'Ada', 'ada@example.test', 'correct-horse-battery');
    const wrongPassword = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ada@example.test', password: 'wrong-password-123' });
    const unknownEmail = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.test', password: 'wrong-password-123' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it('throttles repeated attempts', async () => {
    const strictApp = createApp({ authAttemptLimit: 3 });
    const attempt = () =>
      request(strictApp)
        .post('/api/v1/auth/login')
        .send({ email: 'x@example.test', password: 'whatever-123' });
    for (let i = 0; i < 3; i += 1) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('sessions and CSRF', () => {
  it('requires a session for protected routes', async () => {
    const response = await request(app).get('/api/v1/auth/me');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('returns the current user and workspaces', async () => {
    const client = await TestClient.signUp(app, 'Ada', 'ada@example.test');
    await client.post('/orgs', { name: 'Acme Labs' });
    const response = await client.get('/auth/me');
    expect(response.status).toBe(200);
    expect(response.body.data.user.email).toBe('ada@example.test');
    expect(response.body.data.workspaces).toHaveLength(1);
    expect(response.body.data.workspaces[0]).toMatchObject({ name: 'Acme Labs', role: 'admin' });
  });

  it('rejects state-changing requests without a valid CSRF token', async () => {
    const client = await TestClient.signUp(app, 'Ada', 'ada@example.test');
    const missing = await client.postWithoutCsrf('/orgs', { name: 'Acme Labs' });
    expect(missing.status).toBe(403);
    client.csrfToken = 'forged-token';
    const forged = await client.post('/orgs', { name: 'Acme Labs' });
    expect(forged.status).toBe(403);
  });

  it('invalidates the session on logout', async () => {
    const client = await TestClient.signUp(app, 'Ada', 'ada@example.test');
    expect((await client.post('/auth/logout')).status).toBe(204);
    expect((await client.get('/auth/me')).status).toBe(401);
    expect(await SessionModel.countDocuments()).toBe(0);
  });

  it('rejects an expired session', async () => {
    const client = await TestClient.signUp(app, 'Ada', 'ada@example.test');
    await SessionModel.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    expect((await client.get('/auth/me')).status).toBe(401);
  });
});
