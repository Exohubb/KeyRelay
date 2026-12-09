/**
 * Test client that behaves like a browser: keeps the session cookie and sends the CSRF
 * token on state-changing requests.
 */
import request from 'supertest';
import type { Express } from 'express';

export class TestClient {
  private readonly agent;
  csrfToken = '';
  userId = '';

  constructor(private readonly app: Express) {
    this.agent = request.agent(app);
  }

  static async signUp(
    app: Express,
    name: string,
    email: string,
    password = 'correct-horse-battery',
  ) {
    const client = new TestClient(app);
    const response = await client.agent.post('/api/v1/auth/signup').send({ name, email, password });
    if (response.status !== 201) throw new Error(`signup failed: ${JSON.stringify(response.body)}`);
    client.csrfToken = response.body.data.csrfToken;
    client.userId = response.body.data.user.id;
    return client;
  }

  get(path: string) {
    return this.agent.get(`/api/v1${path}`);
  }
  post(path: string, body?: object) {
    return this.agent.post(`/api/v1${path}`).set('X-CSRF-Token', this.csrfToken).send(body);
  }
  put(path: string, body?: object) {
    return this.agent.put(`/api/v1${path}`).set('X-CSRF-Token', this.csrfToken).send(body);
  }
  patch(path: string, body?: object) {
    return this.agent.patch(`/api/v1${path}`).set('X-CSRF-Token', this.csrfToken).send(body);
  }
  delete(path: string) {
    return this.agent.delete(`/api/v1${path}`).set('X-CSRF-Token', this.csrfToken);
  }
  /** A request without the CSRF header, to test that the server rejects it. */
  postWithoutCsrf(path: string, body?: object) {
    return this.agent.post(`/api/v1${path}`).send(body);
  }
}

/** Creates an organization as `admin`, invites and onboards members with the given roles. */
export async function createWorkspace(app: Express, adminEmail = 'admin@acme.test') {
  const admin = await TestClient.signUp(app, 'Ada Admin', adminEmail);
  const org = await admin.post('/orgs', { name: 'Acme Labs' });
  return { admin, orgId: org.body.data.id as string };
}

export async function addMember(
  app: Express,
  admin: TestClient,
  orgId: string,
  email: string,
  role: 'admin' | 'manager' | 'employee',
  name = 'Team Member',
) {
  const invite = await admin.post(`/orgs/${orgId}/invitations`, { email, role });
  const token = (invite.body.data.inviteUrl as string).split('/invite/')[1];
  const member = await TestClient.signUp(app, name, email);
  const accepted = await member.post(`/invitations/${token}/accept`);
  if (accepted.status !== 200) throw new Error(`accept failed: ${JSON.stringify(accepted.body)}`);
  return member;
}

export interface TestResourceOverrides {
  name?: string;
  description?: string;
  mechanism?: 'vault' | 'gateway' | 'direct';
  permissionLevels?: string[];
  maxDurationHours?: number;
  requiresApproval?: boolean;
  allowedDepartmentIds?: string[];
  gateway?: {
    provider?: 'gemini' | 'openai' | 'groq' | 'openrouter';
    allowedModels?: string[];
    requestsPerMinute?: number;
    dailyRequestLimit?: number;
  };
  /** The secret to store. Pass `false` to leave the resource without a credential. */
  credential?: string | false;
}

export const TEST_PROVIDER_SECRET = 'sk-test-company-secret-0123456789';

/** Creates a resource and, by default, stores a credential so it is ready to be requested. */
export async function createResource(
  admin: TestClient,
  orgId: string,
  overrides: TestResourceOverrides = {},
) {
  const { credential, gateway, ...resource } = overrides;
  const mechanism = resource.mechanism ?? 'gateway';
  const response = await admin.post(`/orgs/${orgId}/resources`, {
    name: 'Gemini API',
    description: 'Shared Gemini key for prototypes',
    category: 'ai',
    provider: 'Google',
    mechanism,
    permissionLevels: ['read', 'write'],
    maxDurationHours: 24 * 7,
    requiresApproval: true,
    allowedDepartmentIds: [],
    ...(mechanism === 'gateway'
      ? {
          gateway: {
            provider: 'gemini',
            allowedModels: [],
            requestsPerMinute: 20,
            dailyRequestLimit: 1000,
            ...gateway,
          },
        }
      : {}),
    ...resource,
  });
  if (response.status !== 201) throw new Error(`resource failed: ${JSON.stringify(response.body)}`);
  const created = response.body.data as { id: string; permissionLevels: string[] };

  if (credential !== false) {
    const saved = await admin.put(`/orgs/${orgId}/resources/${created.id}/credential`, {
      secret: credential ?? TEST_PROVIDER_SECRET,
    });
    if (saved.status !== 201) throw new Error(`credential failed: ${JSON.stringify(saved.body)}`);
  }
  return created;
}

export const requestBody = (resourceId: string, overrides: Record<string, unknown> = {}) => ({
  resourceId,
  permissionLevel: 'read',
  durationHours: 24,
  reason: 'Prototype work for the Q3 launch',
  ...overrides,
});

/**
 * Standard fixture: an admin, an Engineering department managed by `manager`, an `employee` in it,
 * and a second manager and employee in a separate Sales department.
 */
export async function createTeam(app: Express) {
  const { admin, orgId } = await createWorkspace(app);
  const manager = await addMember(app, admin, orgId, 'mia@acme.test', 'manager', 'Mia Manager');
  const employee = await addMember(app, admin, orgId, 'eli@acme.test', 'employee', 'Eli Employee');
  const salesManager = await addMember(app, admin, orgId, 'sam@acme.test', 'manager', 'Sam Sales');
  const salesEmployee = await addMember(
    app,
    admin,
    orgId,
    'sue@acme.test',
    'employee',
    'Sue Seller',
  );

  const engineering = (
    await admin.post(`/orgs/${orgId}/departments`, {
      name: 'Engineering',
      managerIds: [manager.userId],
    })
  ).body.data;
  const sales = (
    await admin.post(`/orgs/${orgId}/departments`, {
      name: 'Sales',
      managerIds: [salesManager.userId],
    })
  ).body.data;
  await admin.patch(`/orgs/${orgId}/members/${employee.userId}`, { departmentId: engineering.id });
  await admin.patch(`/orgs/${orgId}/members/${manager.userId}`, { departmentId: engineering.id });
  await admin.patch(`/orgs/${orgId}/members/${salesEmployee.userId}`, { departmentId: sales.id });
  await admin.patch(`/orgs/${orgId}/members/${salesManager.userId}`, { departmentId: sales.id });

  return { admin, orgId, manager, employee, salesManager, salesEmployee, engineering, sales };
}
