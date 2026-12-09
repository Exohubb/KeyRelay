/**
 * Tests the invitation workflow, including expiry, revocation, wrong-recipient and concurrent acceptance.
 */
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { InvitationModel } from '../src/modules/invitations/invitation.model.js';
import { MembershipModel } from '../src/modules/members/membership.model.js';
import { createWorkspace, TestClient } from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();
const app = createApp({ authAttemptLimit: 1000, requestsPerMinute: 100_000 });

const tokenFrom = (inviteUrl: string) => inviteUrl.split('/invite/')[1] as string;

describe('invitations', () => {
  it('creates an invitation and stores only a hash of the token', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const response = await admin.post(`/orgs/${orgId}/invitations`, {
      email: 'New@Acme.test',
      role: 'employee',
    });
    expect(response.status).toBe(201);
    expect(response.body.data.email).toBe('new@acme.test');

    const token = tokenFrom(response.body.data.inviteUrl);
    const stored = await InvitationModel.findOne().lean();
    expect(stored?.tokenHash).not.toBe(token);
    expect(JSON.stringify(stored)).not.toContain(token);

    const list = await admin.get(`/orgs/${orgId}/invitations`);
    expect(JSON.stringify(list.body)).not.toContain(token);
  });

  it('lets an invitee preview, then join with the invited role', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const invite = await admin.post(`/orgs/${orgId}/invitations`, {
      email: 'mia@acme.test',
      role: 'manager',
    });
    const token = tokenFrom(invite.body.data.inviteUrl);

    const mia = await TestClient.signUp(app, 'Mia', 'mia@acme.test');
    const preview = await mia.get(`/invitations/${token}`);
    expect(preview.body.data).toMatchObject({
      organizationName: 'Acme Labs',
      role: 'manager',
      invitedBy: 'Ada Admin',
    });

    const accepted = await mia.post(`/invitations/${token}/accept`);
    expect(accepted.status).toBe(200);
    const me = await mia.get('/auth/me');
    expect(me.body.data.workspaces[0]).toMatchObject({ name: 'Acme Labs', role: 'manager' });
  });

  it('refuses to accept an invitation sent to another email', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const invite = await admin.post(`/orgs/${orgId}/invitations`, {
      email: 'mia@acme.test',
      role: 'employee',
    });
    const eve = await TestClient.signUp(app, 'Eve', 'eve@evil.test');
    const response = await eve.post(`/invitations/${tokenFrom(invite.body.data.inviteUrl)}/accept`);
    expect(response.status).toBe(403);
    expect(await MembershipModel.countDocuments({ userId: eve.userId })).toBe(0);
  });

  it('cannot be accepted twice', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const invite = await admin.post(`/orgs/${orgId}/invitations`, {
      email: 'mia@acme.test',
      role: 'employee',
    });
    const token = tokenFrom(invite.body.data.inviteUrl);
    const mia = await TestClient.signUp(app, 'Mia', 'mia@acme.test');
    expect((await mia.post(`/invitations/${token}/accept`)).status).toBe(200);
    expect((await mia.post(`/invitations/${token}/accept`)).status).toBe(404);
  });

  it('creates exactly one membership when accepted concurrently', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const invite = await admin.post(`/orgs/${orgId}/invitations`, {
      email: 'mia@acme.test',
      role: 'employee',
    });
    const token = tokenFrom(invite.body.data.inviteUrl);
    const mia = await TestClient.signUp(app, 'Mia', 'mia@acme.test');

    const results = await Promise.all(
      Array.from({ length: 5 }, () => mia.post(`/invitations/${token}/accept`)),
    );
    expect(results.filter((response) => response.status === 200)).toHaveLength(1);
    expect(await MembershipModel.countDocuments({ userId: mia.userId })).toBe(1);
  });

  it('rejects expired and revoked invitations', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const expired = await admin.post(`/orgs/${orgId}/invitations`, {
      email: 'old@acme.test',
      role: 'employee',
    });
    await InvitationModel.updateOne(
      { email: 'old@acme.test' },
      { expiresAt: new Date(Date.now() - 1000) },
    );
    const oldUser = await TestClient.signUp(app, 'Old', 'old@acme.test');
    expect(
      (await oldUser.post(`/invitations/${tokenFrom(expired.body.data.inviteUrl)}/accept`)).status,
    ).toBe(404);

    const revoked = await admin.post(`/orgs/${orgId}/invitations`, {
      email: 'rev@acme.test',
      role: 'employee',
    });
    expect((await admin.delete(`/orgs/${orgId}/invitations/${revoked.body.data.id}`)).status).toBe(
      204,
    );
    const revUser = await TestClient.signUp(app, 'Rev', 'rev@acme.test');
    expect(
      (await revUser.post(`/invitations/${tokenFrom(revoked.body.data.inviteUrl)}/accept`)).status,
    ).toBe(404);
  });

  it('allows re-inviting an email whose earlier invitation expired', async () => {
    const { admin, orgId } = await createWorkspace(app);
    await admin.post(`/orgs/${orgId}/invitations`, { email: 'late@acme.test', role: 'employee' });
    await InvitationModel.updateOne(
      { email: 'late@acme.test' },
      { expiresAt: new Date(Date.now() - 1000) },
    );
    const again = await admin.post(`/orgs/${orgId}/invitations`, {
      email: 'late@acme.test',
      role: 'employee',
    });
    expect(again.status).toBe(201);
  });

  it('rejects duplicate pending invitations and invitations for existing members', async () => {
    const { admin, orgId } = await createWorkspace(app);
    await admin.post(`/orgs/${orgId}/invitations`, { email: 'mia@acme.test', role: 'employee' });
    const duplicate = await admin.post(`/orgs/${orgId}/invitations`, {
      email: 'mia@acme.test',
      role: 'employee',
    });
    expect(duplicate.status).toBe(409);

    const self = await admin.post(`/orgs/${orgId}/invitations`, {
      email: 'admin@acme.test',
      role: 'employee',
    });
    expect(self.status).toBe(409);
  });

  it('cannot revoke an invitation that belongs to another organization', async () => {
    const { admin: adminA, orgId: orgA } = await createWorkspace(app, 'admin-a@a.test');
    const invite = await adminA.post(`/orgs/${orgA}/invitations`, {
      email: 'mia@a.test',
      role: 'employee',
    });
    const adminB = await TestClient.signUp(app, 'Bob', 'bob@b.test');
    const orgB = (await adminB.post('/orgs', { name: 'Beta' })).body.data.id;
    const response = await adminB.delete(`/orgs/${orgB}/invitations/${invite.body.data.id}`);
    expect(response.status).toBe(404);
    expect((await InvitationModel.findById(invite.body.data.id).lean())?.status).toBe('pending');
  });
});
