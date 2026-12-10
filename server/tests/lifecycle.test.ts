/**
 * Tests the lifecycle features around access: background expiry, expiry warnings, offboarding,
 * notifications, audit search and analytics.
 */
import { describe, expect, it } from 'vitest';
import { AccessGrantModel } from '../src/modules/grants/accessGrant.model.js';
import { VirtualKeyModel } from '../src/modules/gateway/virtualKey.model.js';
import { MembershipModel } from '../src/modules/members/membership.model.js';
import { NotificationModel } from '../src/modules/notifications/notification.model.js';
import { AccessRequestModel } from '../src/modules/requests/accessRequest.model.js';
import { DepartmentModel } from '../src/modules/departments/department.model.js';
import { AuditLogModel } from '../src/modules/audit/auditLog.model.js';
import { runWorkerCycle } from '../src/worker/cycle.js';
import { createFakeGithub } from './helpers/fakeGithub.js';
import { chatBody, setupGateway } from './helpers/gatewayFixture.js';
import { createResource, requestBody } from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();
const DAY = 86_400_000;

describe('background expiry (local access)', () => {
  it('closes overdue grants and keys, and tells the person once', async () => {
    const ctx = await setupGateway();
    await AccessGrantModel.updateOne(
      { _id: ctx.grant.id },
      { expiresAt: new Date(Date.now() - 1000) },
    );
    const github = createFakeGithub('t');

    const first = await runWorkerCycle({ fetchImpl: github.fetchImpl });
    const second = await runWorkerCycle({ fetchImpl: github.fetchImpl });

    expect(first.expiredLocal).toBe(1);
    expect(second.expiredLocal).toBe(0);
    expect((await AccessGrantModel.findById(ctx.grant.id).lean())?.status).toBe('expired');
    expect((await VirtualKeyModel.findById(ctx.key.id).lean())?.status).toBe('revoked');
    expect(await AuditLogModel.countDocuments({ action: 'grant.expired' })).toBe(1);
    const entry = await AuditLogModel.findOne({ action: 'grant.expired' }).lean();
    expect(entry?.system).toBe(true);
    expect(entry?.actorUserId).toBeUndefined();
    expect(
      await NotificationModel.countDocuments({
        type: 'access_expired',
        userId: ctx.employee.userId,
      }),
    ).toBe(1);
  });

  it('warns about access ending within a day, once, and again after a renewal', async () => {
    const ctx = await setupGateway();
    const github = createFakeGithub('t');
    await AccessGrantModel.updateOne(
      { _id: ctx.grant.id },
      { expiresAt: new Date(Date.now() + 3 * 3_600_000) },
    );

    expect((await runWorkerCycle({ fetchImpl: github.fetchImpl })).warned).toBe(1);
    expect((await runWorkerCycle({ fetchImpl: github.fetchImpl })).warned).toBe(0);
    expect(await NotificationModel.countDocuments({ type: 'access_expiring' })).toBe(1);

    const renewal = await ctx.employee.post(`${ctx.base}/grants/${ctx.grant.id}/renewals`, {
      durationHours: 4,
      reason: 'Still working on this',
    });
    await ctx.manager.post(`${ctx.base}/requests/${renewal.body.data.id}/approve`, {
      durationHours: 4,
    });
    await AccessGrantModel.updateOne(
      { _id: ctx.grant.id },
      { expiresAt: new Date(Date.now() + 2 * 3_600_000) },
    );
    expect((await runWorkerCycle({ fetchImpl: github.fetchImpl })).warned).toBe(1);
  });

  it('sends one warning and one expiry notice even when several workers run at once', async () => {
    const ctx = await setupGateway();
    const github = createFakeGithub('t');
    await AccessGrantModel.updateOne(
      { _id: ctx.grant.id },
      { expiresAt: new Date(Date.now() + 3 * 3_600_000) },
    );
    await Promise.all([1, 2, 3, 4].map(() => runWorkerCycle({ fetchImpl: github.fetchImpl })));
    expect(await NotificationModel.countDocuments({ type: 'access_expiring' })).toBe(1);

    await AccessGrantModel.updateOne(
      { _id: ctx.grant.id },
      { expiresAt: new Date(Date.now() - 1000) },
    );
    await Promise.all([1, 2, 3, 4].map(() => runWorkerCycle({ fetchImpl: github.fetchImpl })));
    expect(await NotificationModel.countDocuments({ type: 'access_expired' })).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: 'grant.expired' })).toBe(1);
  });

  it('does not touch active, unexpired grants', async () => {
    const ctx = await setupGateway();
    await runWorkerCycle({ fetchImpl: createFakeGithub('t').fetchImpl });
    expect((await AccessGrantModel.findById(ctx.grant.id).lean())?.status).toBe('active');
    expect((await ctx.call()).status).toBe(200);
  });
});

describe('offboarding', () => {
  it('locks the person out at once and revokes local access, keys and open requests', async () => {
    const ctx = await setupGateway();
    const other = await createResource(ctx.admin, ctx.orgId, {
      name: 'Postgres',
      mechanism: 'vault',
    });
    await ctx.employee.post(`${ctx.base}/requests`, requestBody(other.id));

    const response = await ctx.admin.post(`${ctx.base}/members/${ctx.employee.userId}/offboard`);
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      alreadyOffboarded: false,
      revokedNow: 1,
      awaitingProviderConfirmation: 0,
      cancelledRequests: 1,
    });

    expect((await MembershipModel.findOne({ userId: ctx.employee.userId }).lean())?.status).toBe(
      'offboarded',
    );
    expect((await ctx.employee.get(`${ctx.base}/resources`)).status).toBe(404);
    expect((await ctx.call()).status).toBe(403);
    expect(await AccessGrantModel.findById(ctx.grant.id).lean()).toMatchObject({
      status: 'revoked',
      revocationReason: 'Offboarded',
    });
    expect(await AccessRequestModel.countDocuments({ isOpen: true })).toBe(0);
    expect(await AuditLogModel.countDocuments({ action: 'member.offboarded' })).toBe(1);
    expect((await ctx.employee.get('/auth/me')).body.data.workspaces).toEqual([]);
  });

  it('removes a manager from the departments they managed', async () => {
    const ctx = await setupGateway();
    const response = await ctx.admin.post(`${ctx.base}/members/${ctx.manager.userId}/offboard`);
    expect(response.body.data.stoppedManaging).toBe(1);
    expect((await DepartmentModel.findOne({ name: 'Engineering' }).lean())?.managerIds).toEqual([]);
  });

  it('can be run again safely and finishes leftover work', async () => {
    const ctx = await setupGateway();
    await ctx.admin.post(`${ctx.base}/members/${ctx.employee.userId}/offboard`);
    const again = await ctx.admin.post(`${ctx.base}/members/${ctx.employee.userId}/offboard`);
    expect(again.status).toBe(200);
    expect(again.body.data).toMatchObject({ alreadyOffboarded: true, revokedNow: 0 });
  });

  it('is limited to admins, tenant-scoped, and protects the last admin and yourself', async () => {
    const ctx = await setupGateway();
    expect(
      (await ctx.manager.post(`${ctx.base}/members/${ctx.employee.userId}/offboard`)).status,
    ).toBe(403);
    expect(
      (await ctx.employee.post(`${ctx.base}/members/${ctx.manager.userId}/offboard`)).status,
    ).toBe(403);
    expect((await ctx.admin.post(`${ctx.base}/members/${ctx.admin.userId}/offboard`)).status).toBe(
      409,
    );
    expect(
      (await ctx.admin.post(`${ctx.base}/members/000000000000000000000000/offboard`)).status,
    ).toBe(404);

    const { TestClient } = await import('./helpers/testClient.js');
    const outsider = await TestClient.signUp(ctx.app, 'Eve', 'eve@evil.test');
    const evilOrg = (await outsider.post('/orgs', { name: 'Evil' })).body.data.id;
    expect(
      (await outsider.post(`/orgs/${evilOrg}/members/${ctx.employee.userId}/offboard`)).status,
    ).toBe(404);
    expect(
      (
        await MembershipModel.findOne({
          userId: ctx.employee.userId,
          organizationId: ctx.orgId,
        }).lean()
      )?.status,
    ).toBe('active');
  });

  it('lets an offboarded person be invited back, with the new role, without their old access returning', async () => {
    const ctx = await setupGateway();
    await ctx.admin.post(`${ctx.base}/members/${ctx.employee.userId}/offboard`);

    const invite = await ctx.admin.post(`${ctx.base}/invitations`, {
      email: 'eli@acme.test',
      role: 'manager',
    });
    expect(invite.status).toBe(201);
    const token = (invite.body.data.inviteUrl as string).split('/invite/')[1];
    expect((await ctx.employee.post(`/invitations/${token}/accept`)).status).toBe(200);

    expect((await ctx.employee.get('/auth/me')).body.data.workspaces[0]).toMatchObject({
      role: 'manager',
    });
    expect((await MembershipModel.findOne({ userId: ctx.employee.userId }).lean())?.status).toBe(
      'active',
    );
    // Coming back does not resurrect the access that was revoked, and the old key stays dead.
    expect((await AccessGrantModel.findById(ctx.grant.id).lean())?.status).toBe('revoked');
    expect((await ctx.call()).status).toBe(403);
  });

  it('does not let an admin offboard themselves even when another admin exists', async () => {
    const ctx = await setupGateway();
    await ctx.admin.patch(`${ctx.base}/members/${ctx.manager.userId}`, { role: 'admin' });
    const response = await ctx.admin.post(`${ctx.base}/members/${ctx.admin.userId}/offboard`);
    expect(response.status).toBe(409);
    expect(response.body.error.message).toMatch(/yourself/);
    expect((await MembershipModel.findOne({ userId: ctx.admin.userId }).lean())?.status).toBe(
      'active',
    );
  });

  it('starts GitHub removal and reports it as pending until GitHub confirms', async () => {
    const TOKEN = 'github_pat_offboarding_test_0123456789';
    const github = createFakeGithub(TOKEN);
    const { createApp } = await import('../src/app.js');
    const { MemoryRateLimiter } = await import('../src/shared/rateLimiter.js');
    const { createTeam } = await import('./helpers/testClient.js');
    const app = createApp({
      authAttemptLimit: 1000,
      requestsPerMinute: 100_000,
      deps: { fetchImpl: github.fetchImpl, rateLimiter: new MemoryRateLimiter() },
    });
    const team = await createTeam(app);
    const base = `/orgs/${team.orgId}`;
    const repo = (
      await team.admin.post(`${base}/resources`, {
        name: 'Repo',
        description: '',
        category: 'developer_tools',
        mechanism: 'direct',
        permissionLevels: ['pull', 'push'],
        maxDurationHours: 48,
        requiresApproval: true,
        allowedDepartmentIds: [],
        direct: { provider: 'github', owner: 'acme', repo: 'platform' },
      })
    ).body.data;
    await team.admin.put(`${base}/resources/${repo.id}/credential`, { secret: TOKEN });
    const request = (
      await team.employee.post(
        `${base}/requests`,
        requestBody(repo.id, { permissionLevel: 'pull', githubUsername: 'eli-dev' }),
      )
    ).body.data;
    await team.manager.post(`${base}/requests/${request.id}/approve`, {});
    await runWorkerCycle({ fetchImpl: github.fetchImpl });
    github.accept('eli-dev');
    await runWorkerCycle({ fetchImpl: github.fetchImpl }, new Date(Date.now() + 120_000));
    expect((await AccessGrantModel.findOne().lean())?.status).toBe('active');

    const result = await team.admin.post(`${base}/members/${team.employee.userId}/offboard`);
    expect(result.body.data).toMatchObject({ revokedNow: 0, awaitingProviderConfirmation: 1 });
    expect((await AccessGrantModel.findOne().lean())?.status).toBe('revocation_pending');
    expect(github.collaborators.has('eli-dev')).toBe(true);

    await runWorkerCycle({ fetchImpl: github.fetchImpl }, new Date(Date.now() + 240_000));
    expect(github.collaborators.has('eli-dev')).toBe(false);
    expect((await AccessGrantModel.findOne().lean())?.status).toBe('revoked');
    const again = await team.admin.post(`${base}/members/${team.employee.userId}/offboard`);
    expect(again.body.data).toMatchObject({
      alreadyOffboarded: true,
      awaitingProviderConfirmation: 0,
    });
  });
});

describe('notifications', () => {
  it('tells reviewers about new requests and requesters about decisions, privately', async () => {
    const ctx = await setupGateway();
    const request = (await ctx.employee.get(`${ctx.base}/requests/mine`)).body.data[0];
    const queue = await NotificationModel.find({ type: 'request_submitted' }).lean();
    const who = queue.map((n) => n.userId.toString());
    expect(who).toEqual(expect.arrayContaining([ctx.manager.userId, ctx.admin.userId]));
    expect(who).not.toContain(ctx.salesManager.userId);
    expect(who).not.toContain(ctx.employee.userId);

    const mine = await ctx.employee.get(`${ctx.base}/notifications`);
    expect(mine.body.data.map((n: { type: string }) => n.type)).toContain('request_approved');
    expect(mine.body.meta.unread).toBeGreaterThan(0);
    expect(request.id).toBeTruthy();

    const theirs = await ctx.salesEmployee.get(`${ctx.base}/notifications`);
    expect(theirs.body.data).toEqual([]);
  });

  it("marks only your own notifications as read, and cannot touch someone else's", async () => {
    const ctx = await setupGateway();
    const managerBefore = (await ctx.manager.get(`${ctx.base}/notifications/unread-count`)).body
      .data.unread;
    expect(managerBefore).toBeGreaterThan(0);
    const employeeIds = (await ctx.employee.get(`${ctx.base}/notifications`)).body.data.map(
      (n: { id: string }) => n.id,
    );

    await ctx.manager.post(`${ctx.base}/notifications/read`, { ids: employeeIds });
    expect(
      (await ctx.employee.get(`${ctx.base}/notifications/unread-count`)).body.data.unread,
    ).toBe(employeeIds.length);

    await ctx.manager.post(`${ctx.base}/notifications/read`, {});
    expect((await ctx.manager.get(`${ctx.base}/notifications/unread-count`)).body.data.unread).toBe(
      0,
    );
    expect(
      (await ctx.employee.get(`${ctx.base}/notifications/unread-count`)).body.data.unread,
    ).toBe(employeeIds.length);
  });

  it('does not let an approval fail because a notification could not be saved', async () => {
    const ctx = await setupGateway();
    const request = (
      await ctx.salesEmployee.post(`${ctx.base}/requests`, requestBody(ctx.resource.id))
    ).body.data;
    const original = NotificationModel.insertMany;
    NotificationModel.insertMany = (() =>
      Promise.reject(new Error('db hiccup'))) as typeof original;
    try {
      const approved = await ctx.salesManager.post(
        `${ctx.base}/requests/${request.id}/approve`,
        {},
      );
      expect(approved.status).toBe(200);
    } finally {
      NotificationModel.insertMany = original;
    }
  });
});

describe('audit search', () => {
  it('is for admins only and searches actions, resources and people', async () => {
    const ctx = await setupGateway();
    expect((await ctx.manager.get(`${ctx.base}/audit`)).status).toBe(403);
    expect((await ctx.employee.get(`${ctx.base}/audit`)).status).toBe(403);

    const all = await ctx.admin.get(`${ctx.base}/audit?pageSize=100`);
    expect(all.body.meta.total).toBeGreaterThan(5);
    expect(all.body.data[0].createdAt >= all.body.data.at(-1).createdAt).toBe(true);

    const byAction = await ctx.admin.get(`${ctx.base}/audit?action=request.approved`);
    expect(
      byAction.body.data.every((e: { action: string }) => e.action === 'request.approved'),
    ).toBe(true);
    expect(byAction.body.meta.total).toBe(1);
    expect(
      (await ctx.admin.get(`${ctx.base}/audit?action=credential.`)).body.data.every(
        (e: { action: string }) => e.action.startsWith('credential.'),
      ),
    ).toBe(true);

    const byResource = await ctx.admin.get(`${ctx.base}/audit?search=Gemini`);
    expect(byResource.body.meta.total).toBeGreaterThan(0);
    // Searching a person finds what they did and what was done about them, and nothing unrelated.
    const byPerson = await ctx.admin.get(`${ctx.base}/audit?search=mia&pageSize=100`);
    const mia = byPerson.body.data as {
      actor: { name: string };
      metadata: Record<string, unknown>;
    }[];
    expect(mia.some((e) => e.actor.name === 'Mia Manager')).toBe(true);
    expect(mia.some((e) => JSON.stringify(e.metadata).includes('mia@acme.test'))).toBe(true);
    expect(
      mia.every(
        (e) => e.actor.name === 'Mia Manager' || JSON.stringify(e).toLowerCase().includes('mia'),
      ),
    ).toBe(true);
    expect(mia.length).toBeLessThan(all.body.data.length);
    expect((await ctx.admin.get(`${ctx.base}/audit?search=zzz-nothing`)).body.meta.total).toBe(0);

    const byActor = await ctx.admin.get(`${ctx.base}/audit?actorId=${ctx.manager.userId}`);
    expect(byActor.body.data.length).toBeGreaterThan(0);
    expect(
      byActor.body.data.every((e: { actor: { id: string } }) => e.actor.id === ctx.manager.userId),
    ).toBe(true);
    expect(byActor.body.meta.total).toBeLessThan(all.body.meta.total);
    const future = await ctx.admin.get(
      `${ctx.base}/audit?from=${encodeURIComponent(new Date(Date.now() + DAY).toISOString())}`,
    );
    expect(future.body.meta.total).toBe(0);
  });

  it("shows automatic events as the system, and never exposes another organization's events", async () => {
    const ctx = await setupGateway();
    await AccessGrantModel.updateOne(
      { _id: ctx.grant.id },
      { expiresAt: new Date(Date.now() - 1000) },
    );
    await runWorkerCycle({ fetchImpl: createFakeGithub('t').fetchImpl });
    const entry = (await ctx.admin.get(`${ctx.base}/audit?action=grant.expired`)).body.data[0];
    expect(entry.actor).toEqual({ id: null, name: 'KeyRelay (automatic)' });

    const { TestClient } = await import('./helpers/testClient.js');
    const other = await TestClient.signUp(ctx.app, 'Bob', 'bob@b.test');
    const otherOrg = (await other.post('/orgs', { name: 'Beta' })).body.data.id;
    const theirs = await other.get(`/orgs/${otherOrg}/audit`);
    expect(theirs.body.data.map((e: { action: string }) => e.action)).toEqual([
      'organization.created',
    ]);
    expect((await other.get(`${ctx.base}/audit`)).status).toBe(404);
  });
});

describe('analytics', () => {
  it('reports real counts for the workspace and only the team for a manager', async () => {
    const ctx = await setupGateway();
    await ctx.call(chatBody());
    const admin = (await ctx.admin.get(`${ctx.base}/analytics/overview`)).body.data;
    expect(admin.scope).toBe('workspace');
    expect(admin.activeAccess).toMatchObject({ total: 1, byMechanism: { gateway: 1 } });
    expect(admin.requestsLast30Days).toMatchObject({
      total: 1,
      approved: 1,
      pending: 0,
      approvalRate: 1,
    });
    expect(admin.topResources[0]).toMatchObject({ name: 'Gemini API', activeGrants: 1 });
    expect(admin.gatewayUsage.at(-1)).toMatchObject({ requests: 1, tokens: 7 });
    expect(admin.requestsLast30Days.averageDecisionHours).toBeGreaterThanOrEqual(0);

    const manager = (await ctx.manager.get(`${ctx.base}/analytics/overview`)).body.data;
    expect(manager.scope).toBe('team');
    expect(manager.activeAccess.total).toBe(1);
    const otherTeam = (await ctx.salesManager.get(`${ctx.base}/analytics/overview`)).body.data;
    expect(otherTeam.activeAccess.total).toBe(0);
    expect(otherTeam.gatewayUsage.every((d: { requests: number }) => d.requests === 0)).toBe(true);
    expect((await ctx.employee.get(`${ctx.base}/analytics/overview`)).status).toBe(403);
  });
});
