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
