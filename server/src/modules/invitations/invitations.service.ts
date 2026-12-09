/**
 * Invitation workflow: create, list, revoke, preview and accept.
 * Acceptance first claims the invitation with an atomic conditional update, so two
 * simultaneous accepts cannot both succeed.
 */
import type { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { generateToken, sha256Hex } from '../../shared/crypto/tokens.js';
import { conflict, forbidden, notFound } from '../../shared/errors.js';
import { recordAudit } from '../audit/audit.service.js';
import { DepartmentModel } from '../departments/department.model.js';
import { MembershipModel } from '../members/membership.model.js';
import { OrganizationModel } from '../organizations/organization.model.js';
import { UserModel } from '../users/user.model.js';
import type { CreateInvitationInput } from './invitations.schemas.js';
import { InvitationModel } from './invitation.model.js';

const INVITATION_TTL_DAYS = 7;

const toPublicInvitation = (invitation: {
  _id: Types.ObjectId;
  email: string;
  role: string;
  status: string;
  departmentId?: Types.ObjectId | null;
  expiresAt: Date;
  createdAt: Date;
}) => ({
  id: invitation._id.toString(),
  email: invitation.email,
  role: invitation.role,
  status: invitation.status,
  departmentId: invitation.departmentId?.toString() ?? null,
  expiresAt: invitation.expiresAt,
  createdAt: invitation.createdAt,
});

export async function createInvitation(
  organizationId: Types.ObjectId,
  inviterId: Types.ObjectId,
  input: CreateInvitationInput,
  ip: string | undefined,
) {
  const existingUser = await UserModel.findOne({ email: input.email }).select('_id').lean();
  if (existingUser) {
    const alreadyMember = await MembershipModel.exists({
      organizationId,
      userId: existingUser._id,
      status: 'active',
    });
    if (alreadyMember) throw conflict('This person is already a member of the organization.');
  }

  if (input.departmentId) {
    const department = await DepartmentModel.exists({ _id: input.departmentId, organizationId });
    if (!department) throw notFound('Department');
  }

  // A stale pending invitation would block the unique index, so close it first.
  await InvitationModel.updateMany(
    { organizationId, email: input.email, status: 'pending', expiresAt: { $lte: new Date() } },
    { status: 'expired' },
  );

  const token = generateToken();
  let invitation;
  try {
    invitation = await InvitationModel.create({
      organizationId,
      email: input.email,
      role: input.role,
      departmentId: input.departmentId ?? null,
      tokenHash: sha256Hex(token),
      invitedBy: inviterId,
      expiresAt: new Date(Date.now() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000),
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw conflict('A pending invitation already exists for this email.');
    }
    throw error;
  }

  await recordAudit({
    organizationId,
    actorUserId: inviterId,
    action: 'invitation.created',
    targetType: 'invitation',
    targetId: invitation._id,
    metadata: { email: input.email, role: input.role },
    ip,
  });

  // The raw token is returned once. Email delivery is not implemented, so the admin shares the link.
  return { ...toPublicInvitation(invitation), inviteUrl: `${env.WEB_ORIGIN}/invite/${token}` };
}

export async function listInvitations(organizationId: Types.ObjectId) {
  const invitations = await InvitationModel.find({ organizationId, status: 'pending' })
    .sort({ createdAt: -1 })
    .lean();
  return invitations.map((invitation) =>
    toPublicInvitation({
      ...invitation,
      status: invitation.expiresAt <= new Date() ? 'expired' : invitation.status,
    }),
  );
}

export async function revokeInvitation(
  organizationId: Types.ObjectId,
  actorUserId: Types.ObjectId,
  invitationId: string,
  ip: string | undefined,
) {
  const invitation = await InvitationModel.findOneAndUpdate(
    { _id: invitationId, organizationId, status: 'pending' },
    { status: 'revoked' },
  );
  if (!invitation) throw notFound('Pending invitation');
  await recordAudit({
    organizationId,
    actorUserId,
    action: 'invitation.revoked',
    targetType: 'invitation',
    targetId: invitation._id,
    metadata: { email: invitation.email },
    ip,
  });
}

async function findUsableInvitation(token: string) {
  const invitation = await InvitationModel.findOne({
    tokenHash: sha256Hex(token),
    status: 'pending',
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!invitation) throw notFound('Invitation');
  return invitation;
}

/** Public preview so the invitee can see where they are joining before signing in. */
export async function previewInvitation(token: string) {
  const invitation = await findUsableInvitation(token);
  const [organization, inviter] = await Promise.all([
    OrganizationModel.findById(invitation.organizationId).lean(),
    UserModel.findById(invitation.invitedBy).lean(),
  ]);
  return {
    organizationName: organization?.name ?? 'Organization',
    invitedBy: inviter?.name ?? 'An administrator',
    email: invitation.email,
    role: invitation.role,
    expiresAt: invitation.expiresAt,
  };
}

export async function acceptInvitation(
  token: string,
  user: { id: Types.ObjectId },
  ip: string | undefined,
) {
  const account = await UserModel.findById(user.id).lean();
  const preview = await InvitationModel.findOne({ tokenHash: sha256Hex(token) }).lean();
  if (!preview) throw notFound('Invitation');
  if (!account || account.email !== preview.email) {
    throw forbidden('This invitation was sent to a different email address.');
  }

  // Atomic claim and the only status/expiry gate: one concurrent request can move the invitation out of "pending".
  const claimed = await InvitationModel.findOneAndUpdate(
    { _id: preview._id, status: 'pending', expiresAt: { $gt: new Date() } },
    { status: 'accepted', acceptedBy: user.id, acceptedAt: new Date() },
  );
  if (!claimed) throw notFound('Invitation');

  try {
    await MembershipModel.findOneAndUpdate(
      { organizationId: claimed.organizationId, userId: user.id },
      {
        $set: {
          role: claimed.role,
          status: 'active',
          departmentId: claimed.departmentId ?? null,
        },
      },
      { upsert: true },
    );
  } catch (error) {
    await InvitationModel.updateOne(
      { _id: claimed._id },
      { status: 'pending', $unset: { acceptedBy: '', acceptedAt: '' } },
    );
    throw error;
  }

  await recordAudit({
    organizationId: claimed.organizationId,
    actorUserId: user.id,
    action: 'invitation.accepted',
    targetType: 'invitation',
    targetId: claimed._id,
    metadata: { role: claimed.role },
    ip,
  });
  return { organizationId: claimed.organizationId.toString(), role: claimed.role };
}
