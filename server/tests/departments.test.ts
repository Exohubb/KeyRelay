/**
 * Tests department management and manager assignment rules.
 */
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { addMember, createWorkspace } from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();
const app = createApp({ authAttemptLimit: 1000, requestsPerMinute: 100_000 });

describe('departments', () => {
  it('creates, renames and lists departments with managers', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const manager = await addMember(app, admin, orgId, 'mia@acme.test', 'manager', 'Mia');

    const created = await admin.post(`/orgs/${orgId}/departments`, {
      name: 'Engineering',
      managerIds: [manager.userId],
    });
    expect(created.status).toBe(201);
    expect(created.body.data.managerIds).toEqual([manager.userId]);
    expect(created.body.data.managers).toEqual([{ id: manager.userId, name: 'Mia' }]);

    const renamed = await admin.patch(`/orgs/${orgId}/departments/${created.body.data.id}`, {
      name: 'Platform',
    });
    expect(renamed.body.data.name).toBe('Platform');

    const list = await manager.get(`/orgs/${orgId}/departments`);
    expect(list.body.data.map((d: { name: string }) => d.name)).toEqual(['Platform']);
  });

  it('rejects employees as department managers', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const employee = await addMember(app, admin, orgId, 'eli@acme.test', 'employee', 'Eli');
    const response = await admin.post(`/orgs/${orgId}/departments`, {
      name: 'Ops',
      managerIds: [employee.userId],
    });
    expect(response.status).toBe(422);
  });

  it('rejects duplicate department names within an organization', async () => {
    const { admin, orgId } = await createWorkspace(app);
    await admin.post(`/orgs/${orgId}/departments`, { name: 'Ops' });
    expect((await admin.post(`/orgs/${orgId}/departments`, { name: 'Ops' })).status).toBe(409);
  });

  it('assigns members to a department and clears the link when the department is deleted', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const employee = await addMember(app, admin, orgId, 'eli@acme.test', 'employee', 'Eli');
    const dept = (await admin.post(`/orgs/${orgId}/departments`, { name: 'Ops' })).body.data;

    const assigned = await admin.patch(`/orgs/${orgId}/members/${employee.userId}`, {
      departmentId: dept.id,
    });
    expect(assigned.body.data.departmentId).toBe(dept.id);

    expect((await admin.delete(`/orgs/${orgId}/departments/${dept.id}`)).status).toBe(204);
    const members = await admin.get(`/orgs/${orgId}/members?search=eli`);
    expect(members.body.data[0].departmentId).toBeNull();
  });

  it('cannot assign a member to a department from another organization', async () => {
    const { admin: adminA, orgId: orgA } = await createWorkspace(app, 'admin-a@a.test');
    const foreign = (await adminA.post(`/orgs/${orgA}/departments`, { name: 'Secret' })).body.data;

    const { admin: adminB, orgId: orgB } = await createWorkspace(app, 'admin-b@b.test');
    const response = await adminB.patch(`/orgs/${orgB}/members/${adminB.userId}`, {
      departmentId: foreign.id,
    });
    expect(response.status).toBe(404);
  });
});
