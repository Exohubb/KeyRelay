/**
 * Tests the access request workflow: policy checks, duplicates, reviewer scope, decisions,
 * self-approval, concurrent approval, and audit trail.
 */
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AccessGrantModel } from '../src/modules/grants/accessGrant.model.js';
import { AuditLogModel } from '../src/modules/audit/auditLog.model.js';
import { AccessRequestModel } from '../src/modules/requests/accessRequest.model.js';
import { createResource, createTeam, requestBody } from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();
const app = createApp({ authAttemptLimit: 1000, requestsPerMinute: 100_000 });

async function setup() {
  const team = await createTeam(app);
  const resource = await createResource(team.admin, team.orgId);
  return { ...team, resource, base: `/orgs/${team.orgId}` };
}

describe('creating requests', () => {
  it('tells reviewers the delivery method and the daily cap they can lower', async () => {
    const { employee, manager, resource, base } = await setup();
    await employee.post(`${base}/requests`, requestBody(resource.id));
    const queue = (await manager.get(`${base}/requests/review`)).body.data;
    expect(queue[0].resource).toMatchObject({
      mechanism: 'gateway',
      gatewayDailyRequestLimit: 1000,
    });
  });

  it("creates a pending request that appears in the requester's list", async () => {
    const { employee, resource, base } = await setup();
    const created = await employee.post(`${base}/requests`, requestBody(resource.id));
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      status: 'pending',
      type: 'new',
      permissionLevel: 'read',
      durationHours: 24,
    });

    const mine = await employee.get(`${base}/requests/mine`);
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0].resource.name).toBe('Gemini API');
  });

  it('enforces the resource policy on level and duration', async () => {
    const { employee, resource, base } = await setup();
    const badLevel = await employee.post(
      `${base}/requests`,
      requestBody(resource.id, { permissionLevel: 'root' }),
    );
    expect(badLevel.status).toBe(422);
    expect(badLevel.body.error.details[0].path).toBe('permissionLevel');

    const tooLong = await employee.post(
      `${base}/requests`,
      requestBody(resource.id, { durationHours: 24 * 30 }),
    );
    expect(tooLong.status).toBe(422);
    expect(tooLong.body.error.details[0].path).toBe('durationHours');

    const shortReason = await employee.post(
      `${base}/requests`,
      requestBody(resource.id, { reason: 'please' }),
    );
    expect(shortReason.status).toBe(422);
  });

  it('rejects a second open request for the same resource', async () => {
    const { employee, resource, base } = await setup();
    await employee.post(`${base}/requests`, requestBody(resource.id));
    const duplicate = await employee.post(`${base}/requests`, requestBody(resource.id));
    expect(duplicate.status).toBe(409);
  });

  it('creates exactly one request when submitted concurrently', async () => {
    const { employee, resource, base } = await setup();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => employee.post(`${base}/requests`, requestBody(resource.id))),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await AccessRequestModel.countDocuments({ resourceId: resource.id })).toBe(1);
  });

  it('allows a new request after the previous one was rejected', async () => {
    const { employee, manager, resource, base } = await setup();
    const first = await employee.post(`${base}/requests`, requestBody(resource.id));
    await manager.post(`${base}/requests/${first.body.data.id}/reject`, {
      note: 'Not this quarter',
    });
    const second = await employee.post(`${base}/requests`, requestBody(resource.id));
    expect(second.status).toBe(201);
  });
});

describe('reviewing requests', () => {
  it('lets a manager approve with changes and creates an active grant', async () => {
    const { employee, manager, resource, base } = await setup();
    const request = (
      await employee.post(
        `${base}/requests`,
        requestBody(resource.id, { permissionLevel: 'write', durationHours: 72 }),
      )
    ).body.data;

    const approved = await manager.post(`${base}/requests/${request.id}/approve`, {
      permissionLevel: 'read',
      durationHours: 8,
      note: 'Read is enough',
    });
    expect(approved.status).toBe(200);
    expect(approved.body.data).toMatchObject({
      status: 'approved',
      decision: { permissionLevel: 'read', durationHours: 8, automatic: false },
    });

    const grants = await employee.get(`${base}/grants/mine`);
    expect(grants.body.data).toHaveLength(1);
    expect(grants.body.data[0]).toMatchObject({ status: 'active', permissionLevel: 'read' });
    const hours = (new Date(grants.body.data[0].expiresAt).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(7.9);
    expect(hours).toBeLessThanOrEqual(8);
  });

  it('refuses approval above the policy maximum', async () => {
    const { employee, manager, resource, base } = await setup();
    const request = (await employee.post(`${base}/requests`, requestBody(resource.id))).body.data;
    const response = await manager.post(`${base}/requests/${request.id}/approve`, {
      durationHours: 24 * 30,
    });
    expect(response.status).toBe(422);
    expect(await AccessGrantModel.countDocuments()).toBe(0);
  });

  it('hides requests from managers of other departments', async () => {
    const { employee, salesManager, resource, base } = await setup();
    const request = (await employee.post(`${base}/requests`, requestBody(resource.id))).body.data;

    expect((await salesManager.get(`${base}/requests/review`)).body.data).toEqual([]);
    expect((await salesManager.get(`${base}/requests/${request.id}`)).status).toBe(404);
    expect((await salesManager.post(`${base}/requests/${request.id}/approve`, {})).status).toBe(
      404,
    );
    expect(
      (await salesManager.post(`${base}/requests/${request.id}/reject`, { note: 'no thanks' }))
        .status,
    ).toBe(404);
    expect(await AccessGrantModel.countDocuments()).toBe(0);
  });

  it("lets admins review any request and shows managers only their team's", async () => {
    const { admin, employee, salesEmployee, manager, resource, base } = await setup();
    await employee.post(`${base}/requests`, requestBody(resource.id));
    await salesEmployee.post(`${base}/requests`, requestBody(resource.id));

    expect((await admin.get(`${base}/requests/review`)).body.meta.total).toBe(2);
    const managerView = await manager.get(`${base}/requests/review`);
    expect(
      managerView.body.data.map((r: { requester: { name: string } }) => r.requester.name),
    ).toEqual(['Eli Employee']);
    expect((await manager.get(`${base}/requests/review/count`)).body.data.open).toBe(1);
  });

  it('forbids employees from reviewing', async () => {
    const { employee, salesEmployee, resource, base } = await setup();
    const request = (await employee.post(`${base}/requests`, requestBody(resource.id))).body.data;
    expect((await salesEmployee.post(`${base}/requests/${request.id}/approve`, {})).status).toBe(
      403,
    );
    expect((await employee.post(`${base}/requests/${request.id}/approve`, {})).status).toBe(403);
    expect((await employee.get(`${base}/requests/review`)).status).toBe(403);
  });

  it('does not let an admin ask for access at all, since admins manage and do not use access', async () => {
    const { admin, resource, base } = await setup();
    const response = await admin.post(`${base}/requests`, requestBody(resource.id));
    expect(response.status).toBe(403);
    expect(await AccessRequestModel.countDocuments({ requesterId: admin.userId })).toBe(0);
  });

  it('does not let a person approve their own request', async () => {
    const { manager, resource, base } = await setup();
    const managerRequest = (await manager.post(`${base}/requests`, requestBody(resource.id))).body
      .data;
    expect((await manager.post(`${base}/requests/${managerRequest.id}/approve`, {})).status).toBe(
      403,
    );
    expect(await AccessGrantModel.countDocuments()).toBe(0);
  });

  it('lets only one of several simultaneous approvals succeed and creates one grant', async () => {
    const { admin, employee, manager, resource, base } = await setup();
    const request = (await employee.post(`${base}/requests`, requestBody(resource.id))).body.data;

    const results = await Promise.all([
      ...Array.from({ length: 4 }, () =>
        manager.post(`${base}/requests/${request.id}/approve`, {}),
      ),
      ...Array.from({ length: 4 }, () => admin.post(`${base}/requests/${request.id}/approve`, {})),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(7);
    expect(await AccessGrantModel.countDocuments()).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: 'request.approved' })).toBe(1);
  });

  it('cannot approve or reject a request that was already decided', async () => {
    const { employee, manager, resource, base } = await setup();
    const request = (await employee.post(`${base}/requests`, requestBody(resource.id))).body.data;
    await manager.post(`${base}/requests/${request.id}/reject`, { note: 'Not now' });
    expect((await manager.post(`${base}/requests/${request.id}/approve`, {})).status).toBe(409);
    expect(
      (await manager.post(`${base}/requests/${request.id}/reject`, { note: 'again' })).status,
    ).toBe(409);
  });

  it('requires a note when rejecting and stores it', async () => {
    const { employee, manager, resource, base } = await setup();
    const request = (await employee.post(`${base}/requests`, requestBody(resource.id))).body.data;
    expect((await manager.post(`${base}/requests/${request.id}/reject`, {})).status).toBe(422);
    const rejected = await manager.post(`${base}/requests/${request.id}/reject`, {
      note: 'Use the shared sandbox instead',
    });
    expect(rejected.body.data).toMatchObject({
      status: 'rejected',
      decision: { note: 'Use the shared sandbox instead' },
    });
    expect(await AccessGrantModel.countDocuments()).toBe(0);
  });

  it('supports a request-more-information conversation', async () => {
    const { employee, manager, resource, base } = await setup();
    const request = (await employee.post(`${base}/requests`, requestBody(resource.id))).body.data;

    const asked = await manager.post(`${base}/requests/${request.id}/request-info`, {
      message: 'Which project is this for?',
    });
    expect(asked.body.data.status).toBe('needs_info');
    expect((await employee.get(`${base}/requests/review`)).status).toBe(403);

    // Still in the manager's open queue, and the requester cannot be double-asked.
    expect((await manager.get(`${base}/requests/review`)).body.data).toHaveLength(1);
    expect(
      (await manager.post(`${base}/requests/${request.id}/request-info`, { message: 'Again?' }))
        .status,
    ).toBe(409);

    const replied = await employee.post(`${base}/requests/${request.id}/reply`, {
      message: 'Project Falcon',
    });
    expect(replied.body.data.status).toBe('pending');
    expect(replied.body.data.thread.map((m: { kind: string }) => m.kind)).toEqual([
      'info_request',
      'reply',
    ]);
    expect(
      (await employee.post(`${base}/requests/${request.id}/reply`, { message: 'Extra reply' }))
        .status,
    ).toBe(409);

    expect((await manager.post(`${base}/requests/${request.id}/approve`, {})).status).toBe(200);
  });

  it('lets requesters cancel open requests only', async () => {
    const { employee, salesEmployee, resource, base } = await setup();
    const request = (await employee.post(`${base}/requests`, requestBody(resource.id))).body.data;
    expect((await salesEmployee.post(`${base}/requests/${request.id}/cancel`)).status).toBe(404);
    expect((await employee.post(`${base}/requests/${request.id}/cancel`)).body.data.status).toBe(
      'cancelled',
    );
    expect((await employee.post(`${base}/requests/${request.id}/cancel`)).status).toBe(409);
  });

  it('keeps requests private from unrelated employees', async () => {
    const { employee, salesEmployee, resource, base } = await setup();
    const request = (await employee.post(`${base}/requests`, requestBody(resource.id))).body.data;
    expect((await salesEmployee.get(`${base}/requests/${request.id}`)).status).toBe(404);
    expect((await employee.get(`${base}/requests/${request.id}`)).status).toBe(200);
  });
});

describe('automatic approval and audit', () => {
  it('grants access immediately when the policy needs no approval', async () => {
    const { admin, employee, orgId, base } = await setup();
    const open = await createResource(admin, orgId, {
      name: 'Sandbox DB',
      requiresApproval: false,
    });
    const response = await employee.post(`${base}/requests`, requestBody(open.id));
    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({ status: 'approved', decision: { automatic: true } });
    expect((await employee.get(`${base}/grants/mine`)).body.data[0].status).toBe('active');
    expect(await AuditLogModel.countDocuments({ action: 'request.auto_approved' })).toBe(1);
  });

  it('records the full decision trail in the audit log', async () => {
    const { employee, manager, resource, base } = await setup();
    const request = (await employee.post(`${base}/requests`, requestBody(resource.id))).body.data;
    await manager.post(`${base}/requests/${request.id}/approve`, { durationHours: 4 });

    const actions = (
      await AuditLogModel.find({ targetType: 'request' }).sort({ createdAt: 1 }).lean()
    ).map((e) => e.action);
    expect(actions).toEqual(['request.created', 'request.approved']);
    const approval = await AuditLogModel.findOne({ action: 'request.approved' }).lean();
    expect(approval?.actorUserId?.toString()).toBe(manager.userId);
    expect(approval?.metadata).toMatchObject({ durationHours: 4, modified: true });
  });
});
