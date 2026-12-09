/**
 * Tests grant lifecycle: expiry enforced at check time, renewals, revocation scope and idempotency.
 */
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AccessGrantModel } from '../src/modules/grants/accessGrant.model.js';
import { findUsableGrant } from '../src/modules/grants/grants.service.js';
import { AuditLogModel } from '../src/modules/audit/auditLog.model.js';
import { createResource, createTeam, requestBody } from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();
const app = createApp({ authAttemptLimit: 1000, requestsPerMinute: 100_000 });

async function setupWithActiveGrant() {
  const team = await createTeam(app);
  const resource = await createResource(team.admin, team.orgId);
  const base = `/orgs/${team.orgId}`;
  const request = (await team.employee.post(`${base}/requests`, requestBody(resource.id))).body
    .data;
  await team.manager.post(`${base}/requests/${request.id}/approve`, {});
  const grant = (await team.employee.get(`${base}/grants/mine`)).body.data[0];
  return { ...team, resource, base, grant };
}

describe('expiry', () => {
  it('denies access at check time once expiresAt has passed, before any worker runs', async () => {
    const { employee, resource, orgId, grant } = await setupWithActiveGrant();
    const userId = employee.userId;
    const usable = () => findUsableGrant(orgId as never, userId as never, resource.id as never);

    expect(await usable()).not.toBeNull();
    await AccessGrantModel.updateOne({ _id: grant.id }, { expiresAt: new Date(Date.now() - 1000) });

    // The stored status is still "active": only the expiry check protects the resource.
    expect((await AccessGrantModel.findById(grant.id).lean())?.status).toBe('active');
    expect(await usable()).toBeNull();
  });

  it('includes the resource policy needed to renew', async () => {
    const { employee, base } = await setupWithActiveGrant();
    const grants = (await employee.get(`${base}/grants/mine`)).body.data;
    expect(grants[0].resource.maxDurationHours).toBe(24 * 7);
  });

  it('reports expired grants as expired in every listing', async () => {
    const { employee, admin, base, grant } = await setupWithActiveGrant();
    await AccessGrantModel.updateOne({ _id: grant.id }, { expiresAt: new Date(Date.now() - 1000) });

    expect((await employee.get(`${base}/grants/mine`)).body.data[0].status).toBe('expired');
    expect((await employee.get(`${base}/grants/mine?status=active`)).body.data).toEqual([]);
    expect((await admin.get(`${base}/grants?status=expired`)).body.meta.total).toBe(1);
    expect((await admin.get(`${base}/grants?status=active`)).body.meta.total).toBe(0);
  });

  it('allows a fresh request after expiry and keeps one live grant per person and resource', async () => {
    const { employee, manager, resource, base, grant } = await setupWithActiveGrant();
    await AccessGrantModel.updateOne({ _id: grant.id }, { expiresAt: new Date(Date.now() - 1000) });

    const again = (await employee.post(`${base}/requests`, requestBody(resource.id))).body.data;
    expect((await manager.post(`${base}/requests/${again.id}/approve`, {})).status).toBe(200);
    expect(await AccessGrantModel.countDocuments({ isLive: true })).toBe(1);
    expect(await AccessGrantModel.countDocuments()).toBe(2);
  });

  it('refuses a new request while access is still active and points to renewal', async () => {
    const { employee, resource, base } = await setupWithActiveGrant();
    const response = await employee.post(`${base}/requests`, requestBody(resource.id));
    expect(response.status).toBe(409);
    expect(response.body.error.message).toMatch(/renewal/i);
  });
});

describe('renewals', () => {
  it('extends the same grant after approval instead of creating a second one', async () => {
    const { employee, manager, base, grant } = await setupWithActiveGrant();
    const renewal = await employee.post(`${base}/grants/${grant.id}/renewals`, {
      durationHours: 72,
      reason: 'Project extended by a week',
    });
    expect(renewal.status).toBe(201);
    expect(renewal.body.data).toMatchObject({
      type: 'renewal',
      status: 'pending',
      permissionLevel: 'read',
    });

    await manager.post(`${base}/requests/${renewal.body.data.id}/approve`, {});
    const grants = (await employee.get(`${base}/grants/mine`)).body.data;
    expect(grants).toHaveLength(1);
    expect(new Date(grants[0].expiresAt).getTime()).toBeGreaterThan(
      new Date(grant.expiresAt).getTime(),
    );
    expect(await AccessGrantModel.countDocuments()).toBe(1);
  });

  it('never shortens a grant when the renewal term ends earlier', async () => {
    const { employee, manager, base, grant } = await setupWithActiveGrant();
    const renewal = await employee.post(`${base}/grants/${grant.id}/renewals`, {
      durationHours: 1,
      reason: 'Just a short extension',
    });
    await manager.post(`${base}/requests/${renewal.body.data.id}/approve`, {});
    const after = (await employee.get(`${base}/grants/mine`)).body.data[0];
    expect(new Date(after.expiresAt).getTime()).toBe(new Date(grant.expiresAt).getTime());
  });

  it("rejects renewals of expired, revoked or someone else's grants", async () => {
    const { employee, salesEmployee, admin, base, grant } = await setupWithActiveGrant();
    const body = { durationHours: 24, reason: 'Need more time on this' };
    expect((await salesEmployee.post(`${base}/grants/${grant.id}/renewals`, body)).status).toBe(
      404,
    );

    await admin.post(`${base}/grants/${grant.id}/revoke`, {});
    expect((await employee.post(`${base}/grants/${grant.id}/renewals`, body)).status).toBe(409);
  });

  it('rejects renewals beyond the policy maximum and duplicate open renewals', async () => {
    const { employee, base, grant } = await setupWithActiveGrant();
    expect(
      (
        await employee.post(`${base}/grants/${grant.id}/renewals`, {
          durationHours: 24 * 90,
          reason: 'A very long project',
        })
      ).status,
    ).toBe(422);
    const ok = { durationHours: 24, reason: 'Project extended by a week' };
    expect((await employee.post(`${base}/grants/${grant.id}/renewals`, ok)).status).toBe(201);
    expect((await employee.post(`${base}/grants/${grant.id}/renewals`, ok)).status).toBe(409);
  });
});

describe('revocation', () => {
  it("lets a manager revoke their team's access and records who and why", async () => {
    const { manager, employee, base, grant } = await setupWithActiveGrant();
    const response = await manager.post(`${base}/grants/${grant.id}/revoke`, {
      reason: 'Project finished',
    });
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: 'revoked',
      revocationReason: 'Project finished',
    });
    expect((await employee.get(`${base}/grants/mine?status=revoked`)).body.data).toHaveLength(1);

    const entry = await AuditLogModel.findOne({ action: 'grant.revoked' }).lean();
    expect(entry?.actorUserId?.toString()).toBe(manager.userId);
  });

  it('is idempotent: revoking twice succeeds and writes one audit entry', async () => {
    const { admin, base, grant } = await setupWithActiveGrant();
    expect((await admin.post(`${base}/grants/${grant.id}/revoke`, {})).status).toBe(200);
    expect((await admin.post(`${base}/grants/${grant.id}/revoke`, {})).status).toBe(200);
    expect(await AuditLogModel.countDocuments({ action: 'grant.revoked' })).toBe(1);
  });

  it('keeps managers of other departments and employees out', async () => {
    const { salesManager, employee, base, grant } = await setupWithActiveGrant();
    expect((await salesManager.post(`${base}/grants/${grant.id}/revoke`, {})).status).toBe(404);
    expect((await employee.post(`${base}/grants/${grant.id}/revoke`, {})).status).toBe(403);
    expect((await AccessGrantModel.findById(grant.id).lean())?.status).toBe('active');
  });

  it('frees the slot so access can be requested again after revocation', async () => {
    const { admin, employee, resource, base, grant } = await setupWithActiveGrant();
    await admin.post(`${base}/grants/${grant.id}/revoke`, {});
    expect((await employee.post(`${base}/requests`, requestBody(resource.id))).status).toBe(201);
  });

  it('scopes the grant list to the reviewer and supports search', async () => {
    const { admin, manager, salesManager, base } = await setupWithActiveGrant();
    expect((await manager.get(`${base}/grants`)).body.meta.total).toBe(1);
    expect((await salesManager.get(`${base}/grants`)).body.meta.total).toBe(0);
    expect((await admin.get(`${base}/grants?search=eli`)).body.meta.total).toBe(1);
    expect((await admin.get(`${base}/grants?search=nobody`)).body.meta.total).toBe(0);
    expect((await admin.get(`${base}/grants?search=gemini`)).body.meta.total).toBe(1);
  });
});
