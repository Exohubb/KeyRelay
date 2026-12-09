/**
 * Tests that important actions create audit entries and that entries cannot be altered.
 */
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AuditLogModel } from '../src/modules/audit/auditLog.model.js';
import { redactSensitive } from '../src/modules/audit/audit.service.js';
import { createWorkspace } from './helpers/testClient.js';
import { useTestDatabase } from './helpers/testDatabase.js';

useTestDatabase();
const app = createApp({ authAttemptLimit: 1000, requestsPerMinute: 100_000 });

describe('audit log', () => {
  it('records organization, invitation and department events with the actor', async () => {
    const { admin, orgId } = await createWorkspace(app);
    await admin.post(`/orgs/${orgId}/invitations`, { email: 'mia@acme.test', role: 'employee' });
    await admin.post(`/orgs/${orgId}/departments`, { name: 'Ops' });

    const actions = (await AuditLogModel.find().sort({ createdAt: 1 }).lean()).map(
      (entry) => entry.action,
    );
    expect(actions).toEqual(['organization.created', 'invitation.created', 'department.created']);

    const entry = await AuditLogModel.findOne({ action: 'invitation.created' }).lean();
    expect(entry?.actorUserId?.toString()).toBe(admin.userId);
    expect(entry?.organizationId.toString()).toBe(orgId);
  });

  it('records role changes with before and after values', async () => {
    const { admin, orgId } = await createWorkspace(app);
    const second = await import('./helpers/testClient.js').then((m) =>
      m.addMember(app, admin, orgId, 'second@acme.test', 'employee', 'Second'),
    );
    await admin.patch(`/orgs/${orgId}/members/${second.userId}`, { role: 'manager' });
    const entry = await AuditLogModel.findOne({ action: 'member.updated' }).lean();
    expect(entry?.metadata).toMatchObject({ role: { from: 'employee', to: 'manager' } });
  });

  it('cannot be updated or deleted', async () => {
    const { orgId } = await createWorkspace(app);
    const entry = await AuditLogModel.findOne({ organizationId: orgId });
    expect(entry).toBeTruthy();

    await expect(
      AuditLogModel.updateOne({ _id: entry!._id }, { action: 'tampered' }),
    ).rejects.toThrow(/append-only/);
    await expect(AuditLogModel.deleteMany({})).rejects.toThrow(/append-only/);
    await expect(AuditLogModel.findByIdAndDelete(entry!._id)).rejects.toThrow(/append-only/);
    entry!.action = 'tampered';
    await expect(entry!.save()).rejects.toThrow(/append-only/);
    await expect(entry!.deleteOne()).rejects.toThrow(/append-only/);
    expect((await AuditLogModel.findById(entry!._id).lean())?.action).toBe('organization.created');
  });

  it('redacts sensitive metadata keys', () => {
    expect(
      redactSensitive({
        email: 'a@b.test',
        password: 'x',
        nested: { apiKey: 'k', token: 't', ok: 1 },
      }),
    ).toEqual({
      email: 'a@b.test',
      password: '[redacted]',
      nested: { apiKey: '[redacted]', token: '[redacted]', ok: 1 },
    });
  });
});
