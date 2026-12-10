/**
 * Tests the resource catalog: policy validation, availability rules, department scoping and tenant isolation.
 */
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  addMember,
  createResource,
  createTeam,
  requestBody,
  TestClient,
} from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();
const app = createApp({ authAttemptLimit: 1000, requestsPerMinute: 100_000 });

const validResource = {
  name: 'GitHub Org',
  description: '',
  category: 'developer_tools',
  mechanism: 'vault',
  permissionLevels: ['read'],
  maxDurationHours: 48,
  requiresApproval: true,
  allowedDepartmentIds: [],
};

describe('resource management', () => {
  it('lets admins create resources and rejects other roles', async () => {
    const { admin, orgId, manager, employee } = await createTeam(app);
    expect((await admin.post(`/orgs/${orgId}/resources`, validResource)).status).toBe(201);
    expect((await manager.post(`/orgs/${orgId}/resources`, validResource)).status).toBe(403);
    expect((await employee.post(`/orgs/${orgId}/resources`, validResource)).status).toBe(403);
  });

  it('requires the GitHub repository for direct-access resources', async () => {
    const { admin, orgId } = await createTeam(app);
    const response = await admin.post(`/orgs/${orgId}/resources`, {
      ...validResource,
      mechanism: 'direct',
      permissionLevels: ['pull'],
    });
    expect(response.status).toBe(422);
    expect(response.body.error.details[0]).toMatchObject({ path: 'direct' });
  });

  it('validates levels, duration and unique names ignoring case', async () => {
    const { admin, orgId } = await createTeam(app);
    const noLevels = await admin.post(`/orgs/${orgId}/resources`, {
      ...validResource,
      permissionLevels: [],
    });
    expect(noLevels.status).toBe(422);
    const dupLevels = await admin.post(`/orgs/${orgId}/resources`, {
      ...validResource,
      permissionLevels: ['read', 'READ'],
    });
    expect(dupLevels.status).toBe(422);
    const zeroDuration = await admin.post(`/orgs/${orgId}/resources`, {
      ...validResource,
      maxDurationHours: 0,
    });
    expect(zeroDuration.status).toBe(422);

    await admin.post(`/orgs/${orgId}/resources`, validResource);
    const duplicate = await admin.post(`/orgs/${orgId}/resources`, {
      ...validResource,
      name: 'github org',
    });
    expect(duplicate.status).toBe(422);
    expect(duplicate.body.error.details[0].path).toBe('name');
  });

  it('rejects restricting a resource to a department from another organization', async () => {
    const { admin, orgId } = await createTeam(app);
    const other = await TestClient.signUp(app, 'Bob', 'bob@b.test');
    const otherOrg = (await other.post('/orgs', { name: 'Beta' })).body.data.id;
    const foreignDept = (await other.post(`/orgs/${otherOrg}/departments`, { name: 'Ops' })).body
      .data;

    const response = await admin.post(`/orgs/${orgId}/resources`, {
      ...validResource,
      allowedDepartmentIds: [foreignDept.id],
    });
    expect(response.status).toBe(422);
  });

  it('archives a resource: hidden from employees, no new requests, still visible to admins', async () => {
    const { admin, orgId, employee } = await createTeam(app);
    const resource = await createResource(admin, orgId);
    expect(
      (await admin.patch(`/orgs/${orgId}/resources/${resource.id}`, { status: 'archived' })).status,
    ).toBe(200);

    const employeeList = await employee.get(`/orgs/${orgId}/resources`);
    expect(employeeList.body.data).toEqual([]);
    expect((await employee.post(`/orgs/${orgId}/requests`, requestBody(resource.id))).status).toBe(
      404,
    );

    const adminList = await admin.get(`/orgs/${orgId}/resources?status=archived`);
    expect(adminList.body.data).toHaveLength(1);
  });
});

describe('resource visibility', () => {
  it('limits department-restricted resources to that department', async () => {
    const { admin, orgId, employee, salesEmployee, engineering } = await createTeam(app);
    const restricted = await createResource(admin, orgId, {
      name: 'Eng Only',
      allowedDepartmentIds: [engineering.id],
    });
    await createResource(admin, orgId, { name: 'Everyone' });

    const engineerNames = (await employee.get(`/orgs/${orgId}/resources`)).body.data.map(
      (r: { name: string }) => r.name,
    );
    const salesNames = (await salesEmployee.get(`/orgs/${orgId}/resources`)).body.data.map(
      (r: { name: string }) => r.name,
    );
    expect(engineerNames).toEqual(['Eng Only', 'Everyone']);
    expect(salesNames).toEqual(['Everyone']);

    // Hidden resources cannot be requested by guessing the id.
    expect(
      (await salesEmployee.post(`/orgs/${orgId}/requests`, requestBody(restricted.id))).status,
    ).toBe(404);
    expect(
      (await employee.post(`/orgs/${orgId}/requests`, requestBody(restricted.id))).status,
    ).toBe(201);
  });

  it("never shows or accepts another organization's resources", async () => {
    const { admin, orgId } = await createTeam(app);
    const foreign = await createResource(admin, orgId, { name: 'Org A Secret' });

    const other = await TestClient.signUp(app, 'Bob', 'bob@b.test');
    const otherOrg = (await other.post('/orgs', { name: 'Beta' })).body.data.id;
    // Bob administers Beta, which cannot request access, so a Beta employee tries to reach Alpha's resource.
    const otherEmployee = await addMember(app, other, otherOrg, 'beth@b.test', 'employee');

    expect((await other.get(`/orgs/${otherOrg}/resources`)).body.data).toEqual([]);
    expect(
      (await otherEmployee.post(`/orgs/${otherOrg}/requests`, requestBody(foreign.id))).status,
    ).toBe(404);
    expect(
      (await other.patch(`/orgs/${otherOrg}/resources/${foreign.id}`, { name: 'Hijacked' })).status,
    ).toBe(404);
    expect((await other.get(`/orgs/${orgId}/resources`)).status).toBe(404);
  });

  it("searches and filters the catalog and reports the caller's own access state", async () => {
    const { admin, orgId, employee } = await createTeam(app);
    const gemini = await createResource(admin, orgId, { name: 'Gemini API' });
    await createResource(admin, orgId, {
      name: 'Postgres Prod',
      description: 'Production database',
      mechanism: 'vault',
    });
    await employee.post(`/orgs/${orgId}/requests`, requestBody(gemini.id));

    const search = await employee.get(`/orgs/${orgId}/resources?search=gem`);
    expect(search.body.data).toHaveLength(1);
    expect(search.body.data[0].myOpenRequest).toMatchObject({ status: 'pending', type: 'new' });
    expect(search.body.data[0].myAccess).toBeNull();

    const byCategory = await employee.get(`/orgs/${orgId}/resources?category=ai`);
    expect(byCategory.body.meta.total).toBe(2);
  });
});
