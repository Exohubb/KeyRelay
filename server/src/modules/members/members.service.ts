/**
 * Membership listing and changes (role, department).
 * All queries are scoped by organization. The last remaining admin cannot be demoted, and nobody
 * who still holds access can become an admin (admins manage the platform and do not use access).
 */
import type { Types } from 'mongoose';
import { conflict, notFound } from '../../shared/errors.js';
import { toSkipLimit } from '../../shared/pagination.js';
import { escapeRegex } from '../../shared/regex.js';
import { recordAudit } from '../audit/audit.service.js';
import { DepartmentModel } from '../departments/department.model.js';
import { AccessGrantModel } from '../grants/accessGrant.model.js';
import { AccessRequestModel, OPEN_REQUEST_STATUSES } from '../requests/accessRequest.model.js';
import { UserModel } from '../users/user.model.js';
import { MembershipModel } from './membership.model.js';
import type { ListMembersQuery, UpdateMemberInput } from './members.schemas.js';

export async function listMembers(organizationId: Types.ObjectId, query: ListMembersQuery) {
  const filter: Record<string, unknown> = { organizationId, status: 'active' };
  if (query.role) filter.role = query.role;

  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    const matchingUsers = await UserModel.find({ $or: [{ name: pattern }, { email: pattern }] })
      .select('_id')
      .lean();
    filter.userId = { $in: matchingUsers.map((user) => user._id) };
  }

  const [memberships, total] = await Promise.all([
    MembershipModel.find(filter)
      .sort({ createdAt: 1 })
      .skip(toSkipLimit(query).skip)
      .limit(query.pageSize)
      .lean(),
    MembershipModel.countDocuments(filter),
  ]);

  const users = await UserModel.find({ _id: { $in: memberships.map((m) => m.userId) } }).lean();
  const usersById = new Map(users.map((user) => [user._id.toString(), user]));

  const items = memberships.flatMap((membership) => {
    const user = usersById.get(membership.userId.toString());
    return user
      ? [
          {
            userId: user._id.toString(),
            name: user.name,
            email: user.email,
            role: membership.role,
            departmentId: membership.departmentId?.toString() ?? null,
            joinedAt: membership.createdAt,
          },
        ]
      : [];
  });
  return { items, total };
}

async function assertAnotherAdminRemains(
  organizationId: Types.ObjectId,
  excludedUserId: Types.ObjectId,
) {
  const otherAdmins = await MembershipModel.countDocuments({
    organizationId,
    status: 'active',
    role: 'admin',
    userId: { $ne: excludedUserId },
  });
  if (otherAdmins === 0) {
    throw conflict('An organization must keep at least one admin. Promote another admin first.');
  }
}

/** Admins never hold access, so a person must hand back what they have before becoming one. */
async function assertHoldsNoAccess(organizationId: Types.ObjectId, userId: Types.ObjectId) {
  const [grants, requests] = await Promise.all([
    AccessGrantModel.countDocuments({
      organizationId,
      userId,
      status: { $in: ['approved', 'provisioning', 'active'] },
      expiresAt: { $gt: new Date() },
    }),
    AccessRequestModel.countDocuments({
      organizationId,
      requesterId: userId,
      status: { $in: OPEN_REQUEST_STATUSES },
    }),
  ]);
  if (grants > 0 || requests > 0) {
    throw conflict(
      'This person still has access or open requests. Admins manage the platform and do not hold access, so revoke their access and cancel their requests first.',
    );
  }
}
export async function updateMember(
  organizationId: Types.ObjectId,
  actorUserId: Types.ObjectId,
  targetUserId: Types.ObjectId,
  input: UpdateMemberInput,
  ip: string | undefined,
) {
  const membership = await MembershipModel.findOne({
    organizationId,
    userId: targetUserId,
    status: 'active',
  });
  if (!membership) throw notFound('Member');

  const changes: Record<string, unknown> = {};

  if (input.role && input.role !== membership.role) {
    if (membership.role === 'admin') await assertAnotherAdminRemains(organizationId, targetUserId);
    if (input.role === 'admin') await assertHoldsNoAccess(organizationId, targetUserId);
    changes.role = { from: membership.role, to: input.role };
    membership.role = input.role;
  }

  if (input.departmentId !== undefined) {
    if (input.departmentId !== null) {
      const department = await DepartmentModel.exists({ _id: input.departmentId, organizationId });
      if (!department) throw notFound('Department');
    }
    changes.departmentId = {
      from: membership.departmentId?.toString() ?? null,
      to: input.departmentId,
    };
    membership.departmentId = input.departmentId as unknown as Types.ObjectId | null;
  }

  if (Object.keys(changes).length > 0) {
    await membership.save();
    await recordAudit({
      organizationId,
      actorUserId,
      action: 'member.updated',
      targetType: 'user',
      targetId: targetUserId,
      metadata: changes,
      ip,
    });
  }
  return membership;
}
