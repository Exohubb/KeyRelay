/**
 * Tests the credential vault: encryption at rest, versioning, controlled retrieval, audit trail,
 * tamper resistance and provider connection checks.
 */
import { describe, expect, it } from 'vitest';
import { AuditLogModel } from '../src/modules/audit/auditLog.model.js';
import { AccessGrantModel } from '../src/modules/grants/accessGrant.model.js';
import { MembershipModel } from '../src/modules/members/membership.model.js';
import { CredentialModel } from '../src/modules/vault/credential.model.js';
import { ResourceModel } from '../src/modules/resources/resource.model.js';
import { createMockUpstream, pinClockMidWindow } from './helpers/gatewayFixture.js';
import { createApp } from '../src/app.js';
import { MemoryRateLimiter } from '../src/shared/rateLimiter.js';
import {
  createResource,
  createTeam,
  requestBody,
  TEST_PROVIDER_SECRET,
} from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();

function setupApp() {
  const upstream = createMockUpstream();
  const app = createApp({
    authAttemptLimit: 1000,
    requestsPerMinute: 100_000,
    deps: { fetchImpl: upstream.fetchImpl, rateLimiter: new MemoryRateLimiter() },
  });
  return { app, upstream };
}

/** A vault resource with a stored credential and an employee who has been approved for it. */
async function vaultWithAccess() {
  const { app, upstream } = setupApp();
  const team = await createTeam(app);
  const resource = await createResource(team.admin, team.orgId, {
    name: 'Prod DB',
    mechanism: 'vault',
    credential: 'postgres://prod:SuperSecret99@db',
  });
  const base = `/orgs/${team.orgId}`;
  const request = (await team.employee.post(`${base}/requests`, requestBody(resource.id))).body
    .data;
  await team.manager.post(`${base}/requests/${request.id}/approve`, {});
  return { app, upstream, ...team, resource, base };
}

describe('storing credentials', () => {
  it('encrypts at rest, shows only a masked preview and never returns the secret', async () => {
    const { app } = setupApp();
    const { admin, orgId } = await createTeam(app);
    const resource = await createResource(admin, orgId, { mechanism: 'vault', credential: false });
    const secret = 'ghp_ThisIsAVeryRealLookingToken1234';

    const saved = await admin.put(`/orgs/${orgId}/resources/${resource.id}/credential`, { secret });
    expect(saved.status).toBe(201);
    expect(saved.body.data).toMatchObject({ version: 1, preview: '••••1234' });
    expect(JSON.stringify(saved.body)).not.toContain(secret);

    const stored = await CredentialModel.findOne().lean();
    expect(JSON.stringify(stored)).not.toContain(secret);
    expect(stored).toMatchObject({ keyId: 'v1' });
    expect(Buffer.from(stored!.iv, 'base64')).toHaveLength(12);

    const listing = await admin.get(`/orgs/${orgId}/resources/${resource.id}/credential`);
    expect(JSON.stringify(listing.body)).not.toContain(secret);
    expect(listing.body.data[0]).toMatchObject({
      version: 1,
      preview: '••••1234',
      current: true,
      createdBy: 'Ada Admin',
    });
    expect(saved.headers['cache-control']).toBe('no-store');
  });

  it('hides even the tail of short secrets', async () => {
    const { app } = setupApp();
    const { admin, orgId } = await createTeam(app);
    const resource = await createResource(admin, orgId, {
      mechanism: 'vault',
      credential: 'short-pw-1',
    });
    const listing = await admin.get(`/orgs/${orgId}/resources/${resource.id}/credential`);
    expect(listing.body.data[0].preview).toBe('••••••••');
  });

  it('keeps every version, marks the newest as current, and writes audit entries without secrets', async () => {
    const { app } = setupApp();
    const { admin, orgId } = await createTeam(app);
    const resource = await createResource(admin, orgId, {
      mechanism: 'vault',
      credential: 'first-secret-value-AAAA',
    });
    await admin.put(`/orgs/${orgId}/resources/${resource.id}/credential`, {
      secret: 'second-secret-value-BBBB',
    });

    const versions = (await admin.get(`/orgs/${orgId}/resources/${resource.id}/credential`)).body
      .data;
    expect(
      versions.map((v: { version: number; current: boolean }) => [v.version, v.current]),
    ).toEqual([
      [2, true],
      [1, false],
    ]);

    const audit = await AuditLogModel.find({ targetType: 'resource', action: /^credential/ })
      .sort({ createdAt: 1 })
      .lean();
    expect(audit.map((e) => e.action)).toEqual(['credential.created', 'credential.rotated']);
    expect(JSON.stringify(audit)).not.toContain('secret-value');
  });

  it('never creates duplicate versions when saved concurrently', async () => {
    const { app } = setupApp();
    const { admin, orgId } = await createTeam(app);
    const resource = await createResource(admin, orgId, { mechanism: 'vault', credential: false });
    const results = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        admin.put(`/orgs/${orgId}/resources/${resource.id}/credential`, {
          secret: `concurrent-secret-${i}-value`,
        }),
      ),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    const versions = (await CredentialModel.find({ resourceId: resource.id }).lean())
      .map((c) => c.version)
      .sort();
    expect(versions).toEqual([1, 2, 3, 4]);
  });

  it('is limited to admins, validates input and is tenant-scoped', async () => {
    const { app } = setupApp();
    const { admin, orgId, manager, employee } = await createTeam(app);
    const resource = await createResource(admin, orgId, { mechanism: 'vault' });
    const path = `/orgs/${orgId}/resources/${resource.id}/credential`;

    expect((await manager.put(path, { secret: 'a-valid-secret-1' })).status).toBe(403);
    expect((await employee.put(path, { secret: 'a-valid-secret-1' })).status).toBe(403);
    expect((await manager.get(path)).status).toBe(403);
    expect((await admin.put(path, { secret: 'short' })).status).toBe(422);

    const other = await (
      await import('./helpers/testClient.js')
    ).TestClient.signUp(app, 'Bob', 'bob@b.test');
    const otherOrg = (await other.post('/orgs', { name: 'Beta' })).body.data.id;
    expect(
      (
        await other.put(`/orgs/${otherOrg}/resources/${resource.id}/credential`, {
          secret: 'a-valid-secret-1',
        })
      ).status,
    ).toBe(404);
    expect((await other.get(`/orgs/${otherOrg}/resources/${resource.id}/credential`)).status).toBe(
      404,
    );
  });

  it('blocks access requests until the resource has a credential', async () => {
    const { app } = setupApp();
    const { admin, orgId, employee } = await createTeam(app);
    const resource = await createResource(admin, orgId, { mechanism: 'vault', credential: false });
    const listed = (await employee.get(`/orgs/${orgId}/resources`)).body.data;
    expect(listed[0].ready).toBe(false);
    const response = await employee.post(`/orgs/${orgId}/requests`, requestBody(resource.id));
    expect(response.status).toBe(409);
    expect(response.body.error.message).toMatch(/not set up yet/);
  });
});

describe('revealing credentials', () => {
  it('gives the secret to someone with active access and records the reveal', async () => {
    const { employee, resource, base, orgId } = await vaultWithAccess();
    const response = await employee.post(`${base}/resources/${resource.id}/credential/reveal`);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ secret: 'postgres://prod:SuperSecret99@db', version: 1 });
    expect(response.headers['cache-control']).toBe('no-store');

    const entry = await AuditLogModel.findOne({ action: 'credential.revealed' }).lean();
    expect(entry?.actorUserId?.toString()).toBe(employee.userId);
    expect(entry?.organizationId.toString()).toBe(orgId);
    expect(entry?.metadata).toMatchObject({ version: 1 });
    expect(JSON.stringify(entry)).not.toContain('SuperSecret99');
  });

  it('refuses people without access, including other departments, and records nothing', async () => {
    const { salesEmployee, manager, resource, base } = await vaultWithAccess();
    expect(
      (await salesEmployee.post(`${base}/resources/${resource.id}/credential/reveal`)).status,
    ).toBe(403);
    expect((await manager.post(`${base}/resources/${resource.id}/credential/reveal`)).status).toBe(
      403,
    );
    expect(await AuditLogModel.countDocuments({ action: 'credential.revealed' })).toBe(0);
  });

  it('stops revealing as soon as access expires, even before any cleanup job runs', async () => {
    const { employee, resource, base } = await vaultWithAccess();
    await AccessGrantModel.updateOne({}, { expiresAt: new Date(Date.now() - 1000) });
    expect((await employee.post(`${base}/resources/${resource.id}/credential/reveal`)).status).toBe(
      403,
    );
  });

  it('stops revealing after revocation', async () => {
    const { admin, employee, resource, base } = await vaultWithAccess();
    const grant = (await employee.get(`${base}/grants/mine`)).body.data[0];
    await admin.post(`${base}/grants/${grant.id}/revoke`, {});
    expect((await employee.post(`${base}/resources/${resource.id}/credential/reveal`)).status).toBe(
      403,
    );
  });

  it('never shows a stored secret to an admin, who manages credentials but does not use them', async () => {
    const { admin, resource, base } = await vaultWithAccess();
    const response = await admin.post(`${base}/resources/${resource.id}/credential/reveal`);
    expect(response.status).toBe(403);
    expect(JSON.stringify(response.body)).not.toContain('SuperSecret99');
    expect(await AuditLogModel.countDocuments({ action: 'credential.revealed' })).toBe(0);
  });

  it('refuses an admin who still holds a grant from before admins were kept away from access', async () => {
    const { employee, resource, base } = await vaultWithAccess();
    // Promotion is normally blocked while someone holds access, so this models older data.
    await MembershipModel.updateOne({ userId: employee.userId }, { role: 'admin' });
    const response = await employee.post(`${base}/resources/${resource.id}/credential/reveal`);
    expect(response.status).toBe(403);
    expect(JSON.stringify(response.body)).not.toContain('SuperSecret99');
    expect(await AuditLogModel.countDocuments({ action: 'credential.revealed' })).toBe(0);
  });
  it('never reveals the credential of a gateway resource, to anyone', async () => {
    const { app } = setupApp();
    const { admin, orgId } = await createTeam(app);
    const resource = await createResource(admin, orgId);
    const response = await admin.post(`/orgs/${orgId}/resources/${resource.id}/credential/reveal`);
    expect(response.status).toBe(409);
    expect(JSON.stringify(response.body)).not.toContain(TEST_PROVIDER_SECRET);
    expect(await AuditLogModel.countDocuments({ action: 'credential.revealed' })).toBe(0);
  });

  it('rate limits reveals', async () => {
    const { employee, resource, base } = await vaultWithAccess();
    const restoreClock = pinClockMidWindow();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i += 1)
      statuses.push(
        (await employee.post(`${base}/resources/${resource.id}/credential/reveal`)).status,
      );
    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    restoreClock();
    expect(statuses.slice(10)).toEqual([429, 429]);
  });

  it('does not return a secret whose ciphertext was moved to another resource', async () => {
    const { app } = setupApp();
    const { admin, orgId, employee, manager } = await createTeam(app);
    const a = await createResource(admin, orgId, {
      name: 'Alpha',
      mechanism: 'vault',
      credential: 'secret-for-resource-A-1111',
    });
    const b = await createResource(admin, orgId, {
      name: 'Bravo',
      mechanism: 'vault',
      credential: 'secret-for-resource-B-2222',
    });
    const stolen = await CredentialModel.findOne({ resourceId: a.id }).lean();
    await CredentialModel.updateOne(
      { resourceId: b.id },
      { iv: stolen!.iv, tag: stolen!.tag, ciphertext: stolen!.ciphertext },
    );

    const request = (await employee.post(`/orgs/${orgId}/requests`, requestBody(b.id))).body.data;
    await manager.post(`/orgs/${orgId}/requests/${request.id}/approve`, {});

    const response = await employee.post(`/orgs/${orgId}/resources/${b.id}/credential/reveal`);
    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain('secret-for-resource');
  });
});

describe('connection check', () => {
  async function gatewayResource() {
    const { app, upstream } = setupApp();
    const { admin, orgId } = await createTeam(app);
    const resource = await createResource(admin, orgId);
    return {
      upstream,
      admin,
      orgId,
      resource,
      path: `/orgs/${orgId}/resources/${resource.id}/credential/verify`,
    };
  }

  it('calls the provider models endpoint with the stored credential and reports success', async () => {
    const { upstream, admin, path } = await gatewayResource();
    upstream.respondWith(() => Response.json({ data: [] }));
    const response = await admin.post(path);
    expect(response.body.data).toMatchObject({ status: 'valid', version: 1 });
    expect(upstream.calls[0]?.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/models',
    );
    expect(upstream.headerOf(0, 'Authorization')).toBe(`Bearer ${TEST_PROVIDER_SECRET}`);
  });

  it('reports a rejected credential (Gemini answers 400) and flags the resource', async () => {
    const { upstream, admin, path, resource } = await gatewayResource();
    upstream.respondWith(() =>
      Response.json(
        { error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } },
        { status: 400 },
      ),
    );
    expect((await admin.post(path)).body.data.status).toBe('rejected');
    expect((await ResourceModel.findById(resource.id).lean())?.credentialRejectedAt).toBeTruthy();

    // A new credential version clears the flag.
    upstream.respondWith(() => Response.json({ data: [] }));
    await admin.put(
      `/orgs/${(await ResourceModel.findById(resource.id).lean())!.organizationId}/resources/${resource.id}/credential`,
      { secret: 'a-brand-new-valid-key' },
    );
    expect((await ResourceModel.findById(resource.id).lean())?.credentialRejectedAt).toBeNull();
  });

  it('reports "unavailable" instead of blaming the credential when the provider is down', async () => {
    const { upstream, admin, path, resource } = await gatewayResource();
    upstream.respondWith(() => new Response('bad gateway', { status: 502 }));
    expect((await admin.post(path)).body.data.status).toBe('unavailable');
    upstream.respondWith(() => {
      throw new TypeError('fetch failed');
    });
    expect((await admin.post(path)).body.data.status).toBe('unavailable');
    expect((await ResourceModel.findById(resource.id).lean())?.credentialRejectedAt).toBeNull();
  });

  it('is only available for gateway resources', async () => {
    const { app } = setupApp();
    const { admin, orgId } = await createTeam(app);
    const vault = await createResource(admin, orgId, { mechanism: 'vault' });
    expect(
      (await admin.post(`/orgs/${orgId}/resources/${vault.id}/credential/verify`)).status,
    ).toBe(409);
  });
});
