/**
 * Tests multi-tenant isolation and role-based authorization.
 * The key guarantees: users cannot see other organizations, and roles only do what they are allowed to.
 */
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { addMember, createWorkspace, TestClient } from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();
const app = createApp({ authAttemptLimit: 1000, requestsPerMinute: 100_000 });

describe('tenant isolation', () => {
  it('makes the creator an admin of the new organization', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const response = await admin.get(`/orgs/${orgId}`);
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ name: 'Acme Labs', role: 'admin' });
  });

  it('returns 404 for an organization the user does not belong to', async () => {
    const { orgId } = await createWorkspace(app);
    const outsider = await TestClient.signUp(app, 'Eve', 'eve@evil.test');
    for (const path of ['', '/members', '/departments', '/invitations']) {
      const response = await outsider.get(`/orgs/${orgId}${path}`);
      expect(response.status, `GET ${path}`).toBe(404);
    }
  });

  it('prevents an admin of one organization from managing another', async () => {
    const { orgId: orgA } = await createWorkspace(app, 'admin-a@a.test');
    const adminB = await TestClient.signUp(app, 'Bob', 'bob@b.test');
    await adminB.post('/orgs', { name: 'Beta Corp' });

    const response = await adminB.post(`/orgs/${orgA}/departments`, { name: 'Hijack' });
    expect(response.status).toBe(404);
  });

  it('does not leak departments across organizations', async () => {
    const { admin: adminA, orgId: orgA } = await createWorkspace(app, 'admin-a@a.test');
    await adminA.post(`/orgs/${orgA}/departments`, { name: 'Engineering' });

    const adminB = await TestClient.signUp(app, 'Bob', 'bob@b.test');
    const orgB = (await adminB.post('/orgs', { name: 'Beta Corp' })).body.data.id;
    const response = await adminB.get(`/orgs/${orgB}/departments`);
    expect(response.body.data).toEqual([]);
  });

  it('rejects malformed organization ids with 404', async () => {
    const { admin } = await createWorkspace(app);
    expect((await admin.get('/orgs/not-an-id')).status).toBe(404);
  });
});

describe('role-based access', () => {
  it('lets managers read members but not change them', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const manager = await addMember(app, admin, orgId, 'mia@acme.test', 'manager', 'Mia');
    const employee = await addMember(app, admin, orgId, 'eli@acme.test', 'employee', 'Eli');

    expect((await manager.get(`/orgs/${orgId}/members`)).status).toBe(200);
    const change = await manager.patch(`/orgs/${orgId}/members/${employee.userId}`, {
      role: 'admin',
    });
    expect(change.status).toBe(403);
  });

  it('blocks employees from member lists, invitations and department changes', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const employee = await addMember(app, admin, orgId, 'eli@acme.test', 'employee', 'Eli');

    expect((await employee.get(`/orgs/${orgId}/members`)).status).toBe(403);
    expect((await employee.get(`/orgs/${orgId}/invitations`)).status).toBe(403);
    expect(
      (await employee.post(`/orgs/${orgId}/invitations`, { email: 'x@acme.test', role: 'admin' }))
        .status,
    ).toBe(403);
    expect((await employee.post(`/orgs/${orgId}/departments`, { name: 'Ops' })).status).toBe(403);
    expect((await employee.get(`/orgs/${orgId}/departments`)).status).toBe(200);
  });

  it('prevents removing the last admin through a role change', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const response = await admin.patch(`/orgs/${orgId}/members/${admin.userId}`, {
      role: 'employee',
    });
    expect(response.status).toBe(409);
  });

  it('allows demoting an admin when another admin exists', async () => {
    const { admin, orgId } = await createWorkspace(app);
    await addMember(app, admin, orgId, 'second@acme.test', 'admin', 'Second');
    const response = await admin.patch(`/orgs/${orgId}/members/${admin.userId}`, {
      role: 'manager',
    });
    expect(response.status).toBe(200);
    expect(response.body.data.role).toBe('manager');
  });

  it('paginates and searches members', async () => {
    const { admin, orgId } = await createWorkspace(app);
    await addMember(app, admin, orgId, 'zoe@acme.test', 'employee', 'Zoe Zhang');
    await addMember(app, admin, orgId, 'yan@acme.test', 'employee', 'Yan Yu');

    const page = await admin.get(`/orgs/${orgId}/members?pageSize=2&page=1`);
    expect(page.body.data).toHaveLength(2);
    expect(page.body.meta).toEqual({ page: 1, pageSize: 2, total: 3 });

    const search = await admin.get(`/orgs/${orgId}/members?search=zoe`);
    expect(search.body.data.map((m: { email: string }) => m.email)).toEqual(['zoe@acme.test']);

    const byRole = await admin.get(`/orgs/${orgId}/members?role=admin`);
    expect(byRole.body.meta.total).toBe(1);
  });
});
