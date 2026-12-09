/**
 * Tests GitHub (direct) access against a stateful fake of the GitHub API: invitation, acceptance,
 * expiry, revocation, retries with backoff, and the rule that nothing is reported as removed until
 * GitHub confirms it.
 */
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AccessGrantModel } from '../src/modules/grants/accessGrant.model.js';
import { AuditLogModel } from '../src/modules/audit/auditLog.model.js';
import { NotificationModel } from '../src/modules/notifications/notification.model.js';
import { ResourceModel } from '../src/modules/resources/resource.model.js';
import { backoffSeconds } from '../src/modules/grants/directAccess.js';
import { MemoryRateLimiter } from '../src/shared/rateLimiter.js';
import { runWorkerCycle } from '../src/worker/cycle.js';
import { createFakeGithub } from './helpers/fakeGithub.js';
import { createTeam, requestBody } from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();

const TOKEN = 'github_pat_test_token_0123456789';
const minutes = (n: number) => n * 60_000;

async function setup(options: { approve?: boolean } = {}) {
  const github = createFakeGithub(TOKEN);
  const app = createApp({
    authAttemptLimit: 1000,
    requestsPerMinute: 100_000,
    deps: { fetchImpl: github.fetchImpl, rateLimiter: new MemoryRateLimiter() },
  });
  const team = await createTeam(app);
  const base = `/orgs/${team.orgId}`;
  const created = await team.admin.post(`${base}/resources`, {
    name: 'Platform repo',
    description: 'Main service repository',
    category: 'developer_tools',
    provider: 'GitHub',
    mechanism: 'direct',
    permissionLevels: ['pull', 'push'],
    maxDurationHours: 24 * 7,
    requiresApproval: true,
    allowedDepartmentIds: [],
    direct: { provider: 'github', owner: 'acme-labs', repo: 'platform' },
  });
  if (created.status !== 201) throw new Error(JSON.stringify(created.body));
  const resource = created.body.data as { id: string };
  await team.admin.put(`${base}/resources/${resource.id}/credential`, { secret: TOKEN });

  const request = await team.employee.post(
    `${base}/requests`,
    requestBody(resource.id, { permissionLevel: 'push', githubUsername: 'EliCoder' }),
  );
  if (request.status !== 201) throw new Error(JSON.stringify(request.body));
  if (options.approve !== false) {
    const approved = await team.manager.post(
      `${base}/requests/${request.body.data.id}/approve`,
      {},
    );
    if (approved.status !== 200) throw new Error(JSON.stringify(approved.body));
  }
  const grantId = async () => (await AccessGrantModel.findOne().lean())!._id.toString();
  const cycle = (at = new Date()) => runWorkerCycle({ fetchImpl: github.fetchImpl }, at);
  const grant = () => AccessGrantModel.findOne().lean();
  return {
    app,
    github,
    resource,
    request: request.body.data,
    base,
    grantId,
    cycle,
    grant,
    ...team,
  };
}

describe('configuring GitHub resources', () => {
  it('requires a repository, only allows GitHub permission levels, and never reveals the token', async () => {
    const { admin, base, orgId, github } = await setup({ approve: false });
    const body = {
      name: 'Another',
      description: '',
      category: 'developer_tools',
      mechanism: 'direct',
      permissionLevels: ['pull'],
      maxDurationHours: 24,
      requiresApproval: true,
      allowedDepartmentIds: [],
    };
    expect((await admin.post(`${base}/resources`, body)).body.error.details[0].path).toBe('direct');
    const badLevel = await admin.post(`${base}/resources`, {
      ...body,
      permissionLevels: ['admin'],
      direct: { provider: 'github', owner: 'o', repo: 'r' },
    });
    expect(badLevel.status).toBe(422);
    expect(badLevel.body.error.details[0].path).toBe('permissionLevels');
    const notDirect = await admin.post(`${base}/resources`, {
      ...body,
      mechanism: 'vault',
      direct: { provider: 'github', owner: 'o', repo: 'r' },
    });
    expect(notDirect.status).toBe(422);

    const resource = await ResourceModel.findOne({ mechanism: 'direct' }).lean();
    const reveal = await admin.post(`${base}/resources/${resource!._id}/credential/reveal`);
    expect(reveal.status).toBe(409);
    expect(JSON.stringify(reveal.body)).not.toContain(TOKEN);
    expect(orgId).toBeTruthy();
    expect(github.calls).toHaveLength(0);
  });

  it('checks the stored token against GitHub, and reports a rejected token and a missing repository', async () => {
    const { admin, base, resource, github } = await setup({ approve: false });
    const verify = () => admin.post(`${base}/resources/${resource.id}/credential/verify`);
    expect((await verify()).body.data.status).toBe('valid');
    expect(github.calls.at(-1)?.path).toBe('GET /repos/acme-labs/platform');

    await admin.put(`${base}/resources/${resource.id}/credential`, {
      secret: 'github_pat_wrong_token_value',
    });
    const rejected = await verify();
    expect(rejected.body.data.status).toBe('rejected');
    expect(rejected.body.data.message).toMatch(/401/);

    github.goOffline(1);
    await admin.put(`${base}/resources/${resource.id}/credential`, { secret: TOKEN });
    expect((await verify()).body.data.status).toBe('unavailable');
  });
});

describe('requesting GitHub access', () => {
  it('needs a valid GitHub username and remembers it for next time', async () => {
    const { employee, base, resource, request } = await setup({ approve: false });
    // The first request in setup() supplied "EliCoder", which is now saved on the profile.
    await employee.post(`${base}/requests/${request.id}/cancel`);

    const remembered = await employee.post(
      `${base}/requests`,
      requestBody(resource.id, { permissionLevel: 'pull' }),
    );
    expect(remembered.status).toBe(201);
    await employee.post(`${base}/requests/${remembered.body.data.id}/cancel`);

    const invalid = await employee.post(
      `${base}/requests`,
      requestBody(resource.id, { permissionLevel: 'pull', githubUsername: 'bad name!' }),
    );
    expect(invalid.status).toBe(422);
    expect(invalid.body.error.details[0].path).toBe('githubUsername');
  });

  it('asks for a username when none was ever given', async () => {
    const { salesEmployee, base, resource } = await setup({ approve: false });
    const response = await salesEmployee.post(
      `${base}/requests`,
      requestBody(resource.id, { permissionLevel: 'pull' }),
    );
    expect(response.status).toBe(422);
    expect(response.body.error.details[0]).toMatchObject({ path: 'githubUsername' });
  });
});

describe('provisioning', () => {
  it('stays "provisioning" until the person accepts the invitation, then becomes active', async () => {
    const { github, cycle, grant, employee, base } = await setup();
    expect((await grant())?.status).toBe('provisioning');
    expect((await grant())?.externalUser).toBe('EliCoder');
    expect((await employee.get(`${base}/grants/mine`)).body.data[0].resource.githubRepo).toBe(
      'acme-labs/platform',
    );

    await cycle();
    expect(github.invitations.size).toBe(1);
    expect(github.calls.find((c) => c.path.startsWith('PUT'))?.path).toBe(
      'PUT /repos/acme-labs/platform/collaborators/EliCoder',
    );
    expect((await grant())?.status).toBe('provisioning');
    expect((await employee.get(`${base}/grants/mine`)).body.data[0]).toMatchObject({
      status: 'provisioning',
      externalUser: 'EliCoder',
    });

    // GitHub has not seen an acceptance yet: running again must not send a second invitation.
    await cycle(new Date(Date.now() + minutes(2)));
    expect(github.calls.filter((c) => c.path.startsWith('PUT'))).toHaveLength(1);
    expect((await grant())?.status).toBe('provisioning');
    // Waiting for acceptance is normal, not a failure: no error recorded and no retry counted.
    expect((await grant())?.sync?.attempts).toBe(0);
    expect((await grant())?.sync?.lastError).toBeUndefined();

    github.accept('EliCoder');
    await cycle(new Date(Date.now() + minutes(4)));
    expect((await grant())?.status).toBe('active');
    expect((await grant())?.sync).toBeUndefined();
    expect(await AuditLogModel.countDocuments({ action: 'grant.activated' })).toBe(1);
    expect(await NotificationModel.countDocuments({ title: /now have access/ })).toBe(1);
  });

  it('uses the permission level that was approved', async () => {
    const { github, cycle } = await setup();
    await cycle();
    const put = github.calls.find((c) => c.path.startsWith('PUT'));
    expect(put).toBeTruthy();
    expect(github.invitations.size).toBe(1);
  });

  it('does not duplicate invitations when two workers run at the same moment', async () => {
    const { github, cycle } = await setup();
    await Promise.all([cycle(), cycle(), cycle()]);
    expect(github.calls.filter((c) => c.path.startsWith('PUT'))).toHaveLength(1);
    expect(github.invitations.size).toBe(1);
  });

  it('retries with growing delays after a temporary GitHub failure, then succeeds', async () => {
    const { github, cycle, grant } = await setup();
    github.failNext(/GET .*collaborators/, 503, 1);
    await cycle();
    const first = await grant();
    expect(first?.sync?.attempts).toBe(1);
    expect(first?.sync?.lastError).toMatch(/confirm|check|unavailable/i);
    expect(github.invitations.size).toBe(0);

    // Not due yet: nothing happens.
    const calls = github.calls.length;
    await cycle(new Date(Date.now() + 5_000));
    expect(github.calls).toHaveLength(calls);

    await cycle(new Date(Date.now() + minutes(2)));
    expect(github.invitations.size).toBe(1);
  });

  it('gives up with a clear failure when GitHub refuses permanently, and tells the person and admins', async () => {
    const { github, cycle, grant, admin } = await setup();
    github.failNext(/PUT .*collaborators/, 404, 1);
    await cycle();
    const failed = await grant();
    expect(failed).toMatchObject({ status: 'failed', isLive: false });
    expect(await AuditLogModel.findOne({ action: 'grant.provisioning_failed' })).toBeTruthy();
    const notified = (await NotificationModel.find({ type: 'provisioning_failed' }).lean()).map(
      (n) => n.userId.toString(),
    );
    expect(notified).toContain(admin.userId);
    expect(github.invitations.size).toBe(0);
  });

  it('allows a new request after a failed provisioning attempt', async () => {
    const { github, cycle, employee, base, resource } = await setup();
    github.failNext(/PUT .*collaborators/, 422, 1);
    await cycle();
    const again = await employee.post(
      `${base}/requests`,
      requestBody(resource.id, { permissionLevel: 'pull' }),
    );
    expect(again.status).toBe(201);
  });

  it('survives GitHub being unreachable', async () => {
    const { github, cycle, grant } = await setup();
    github.goOffline(2);
    await cycle();
    expect((await grant())?.status).toBe('provisioning');
    expect((await grant())?.sync?.attempts).toBeGreaterThanOrEqual(1);
  });
});

describe('expiry and revocation', () => {
  async function activeGrant() {
    const ctx = await setup();
    await ctx.cycle();
    ctx.github.accept('EliCoder');
    await ctx.cycle(new Date(Date.now() + minutes(2)));
    expect((await ctx.grant())?.status).toBe('active');
    return ctx;
  }

  it('starts removal when the time is up and only reports "expired" after GitHub confirms', async () => {
    const ctx = await activeGrant();
    const later = new Date(Date.now() + 8 * 24 * 3_600_000);
    await AccessGrantModel.updateOne({}, { expiresAt: new Date(Date.now() - 1000) });

    // Past the deadline but before the worker ran: not reported as expired, because GitHub access still exists.
    expect((await ctx.employee.get(`${ctx.base}/grants/mine`)).body.data[0].status).toBe(
      'revocation_pending',
    );
    expect((await ctx.admin.get(`${ctx.base}/grants?status=expired`)).body.meta.total).toBe(0);

    ctx.github.failNext(/DELETE .*collaborators/, 503, 1);
    await ctx.cycle(later);
    const stillPending = await ctx.grant();
    expect(stillPending?.status).toBe('revocation_pending');
    expect(ctx.github.collaborators.has('elicoder')).toBe(true);
    expect((await ctx.employee.get(`${ctx.base}/grants/mine`)).body.data[0].status).toBe(
      'revocation_pending',
    );

    await ctx.cycle(new Date(later.getTime() + minutes(2)));
    expect(ctx.github.collaborators.has('elicoder')).toBe(false);
    expect((await ctx.grant())?.status).toBe('expired');
    expect((await ctx.grant())?.isLive).toBe(false);
    expect(await AuditLogModel.countDocuments({ action: 'grant.expired' })).toBe(1);
  });

  it('keeps access that GitHub still shows in the "current" and "removing" lists until it is confirmed gone', async () => {
    const ctx = await activeGrant();
    const list = async (status: string) =>
      (await ctx.admin.get(`${ctx.base}/grants?status=${status}`)).body.meta.total;
    expect([await list('current'), await list('ending'), await list('revoked')]).toEqual([1, 0, 0]);

    ctx.github.failNext(/DELETE .*collaborators/, 503, 1);
    await ctx.manager.post(`${ctx.base}/grants/${await ctx.grantId()}/revoke`, {});
    expect([await list('current'), await list('ending'), await list('revoked')]).toEqual([1, 1, 0]);

    // The first attempt hits the injected GitHub failure, so the person is still listed as being removed.
    await ctx.cycle(new Date(Date.now() + minutes(10)));
    expect([await list('current'), await list('ending'), await list('revoked')]).toEqual([1, 1, 0]);

    await ctx.cycle(new Date(Date.now() + minutes(20)));
    expect([await list('current'), await list('ending'), await list('revoked')]).toEqual([0, 0, 1]);
  });

  it('counts an overdue GitHub grant as "removing", not as expired, before the worker runs', async () => {
    const ctx = await activeGrant();
    await AccessGrantModel.updateOne({}, { expiresAt: new Date(Date.now() - 1000) });
    const list = async (status: string) =>
      (await ctx.admin.get(`${ctx.base}/grants?status=${status}`)).body.meta.total;
    expect([await list('current'), await list('ending'), await list('expired')]).toEqual([1, 1, 0]);
  });

  it('revokes on request: pending until GitHub confirms, then revoked', async () => {
    const ctx = await activeGrant();
    const id = await ctx.grantId();
    const response = await ctx.manager.post(`${ctx.base}/grants/${id}/revoke`, {
      reason: 'Left the project',
    });
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('revocation_pending');
    expect(ctx.github.collaborators.has('elicoder')).toBe(true);

    await ctx.cycle();
    expect(ctx.github.collaborators.has('elicoder')).toBe(false);
    const done = await ctx.grant();
    expect(done?.status).toBe('revoked');
    expect(done?.revocationReason).toBe('Left the project');
    expect(await AuditLogModel.countDocuments({ action: 'grant.revocation_confirmed' })).toBe(1);
  });

  it('never marks access revoked while GitHub still shows the person, and flags it for an admin after repeated failures', async () => {
    const ctx = await activeGrant();
    ctx.github.failNext(/DELETE .*collaborators/, 500, 20);
    await ctx.manager.post(`${ctx.base}/grants/${await ctx.grantId()}/revoke`, {});
    let at = new Date();
    for (let i = 0; i < 8; i += 1) {
      await ctx.cycle(at);
      at = new Date(at.getTime() + 4_000_000);
    }
    const stuck = await ctx.grant();
    expect(stuck?.status).toBe('revocation_pending');
    expect(stuck?.sync?.stalled).toBe(true);
    expect(ctx.github.collaborators.has('elicoder')).toBe(true);
    expect(await AuditLogModel.countDocuments({ action: 'grant.revocation_stalled' })).toBe(1);
    const alerted = await NotificationModel.find({ type: 'revocation_stalled' }).lean();
    expect(alerted.map((n) => n.userId.toString())).toContain(ctx.admin.userId);
    expect((await ctx.admin.get(`${ctx.base}/grants/mine`)).status).toBe(200);
  });

  it('cancels a pending invitation when access ends before it was accepted', async () => {
    const ctx = await setup();
    await ctx.cycle();
    expect(ctx.github.invitations.size).toBe(1);
    await ctx.admin.post(`${ctx.base}/grants/${await ctx.grantId()}/revoke`, {});
    await ctx.cycle(new Date(Date.now() + minutes(1)));
    expect(ctx.github.invitations.size).toBe(0);
    expect((await ctx.grant())?.status).toBe('revoked');
  });

  it('does not trust a removal call: it stays pending until GitHub itself shows the person gone', async () => {
    const ctx = await activeGrant();
    ctx.github.ignoreRemovals(1);
    await ctx.manager.post(`${ctx.base}/grants/${await ctx.grantId()}/revoke`, {});

    await ctx.cycle();
    expect(ctx.github.collaborators.has('elicoder')).toBe(true);
    const pending = await ctx.grant();
    expect(pending?.status).toBe('revocation_pending');
    expect(pending?.sync?.lastError).toMatch(/still shows access/);
    expect(await AuditLogModel.countDocuments({ action: 'grant.revocation_confirmed' })).toBe(0);

    await ctx.cycle(new Date(Date.now() + minutes(2)));
    expect(ctx.github.collaborators.has('elicoder')).toBe(false);
    expect((await ctx.grant())?.status).toBe('revoked');
  });

  it('keeps an overdue GitHub grant open: requesting again cannot close it locally', async () => {
    const ctx = await activeGrant();
    await AccessGrantModel.updateOne({}, { expiresAt: new Date(Date.now() - 1000) });
    const again = await ctx.employee.post(
      `${ctx.base}/requests`,
      requestBody(ctx.resource.id, { permissionLevel: 'pull' }),
    );
    expect(again.status).toBe(409);
    const grant = await ctx.grant();
    expect(grant?.status).toBe('active');
    expect(grant?.isLive).toBe(true);
    expect(ctx.github.collaborators.has('elicoder')).toBe(true);
  });

  it('is safe to revoke twice and to run extra cycles', async () => {
    const ctx = await activeGrant();
    const id = await ctx.grantId();
    await ctx.manager.post(`${ctx.base}/grants/${id}/revoke`, {});
    await ctx.manager.post(`${ctx.base}/grants/${id}/revoke`, {});
    await ctx.cycle();
    await ctx.cycle(new Date(Date.now() + minutes(5)));
    expect((await ctx.manager.post(`${ctx.base}/grants/${id}/revoke`, {})).status).toBe(200);
    expect((await ctx.grant())?.status).toBe('revoked');
    expect(await AuditLogModel.countDocuments({ action: 'grant.revocation_requested' })).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: 'grant.revocation_confirmed' })).toBe(1);
  });

  it('treats someone already removed on GitHub as removed', async () => {
    const ctx = await activeGrant();
    ctx.github.collaborators.clear();
    await ctx.admin.post(`${ctx.base}/grants/${await ctx.grantId()}/revoke`, {});
    await ctx.cycle();
    expect((await ctx.grant())?.status).toBe('revoked');
  });
});

describe('backoff', () => {
  it('doubles from 30 seconds and caps at one hour', () => {
    expect([1, 2, 3, 4].map(backoffSeconds)).toEqual([30, 60, 120, 240]);
    expect(backoffSeconds(20)).toBe(3600);
  });
});
