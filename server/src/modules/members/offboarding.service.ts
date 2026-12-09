/**
 * Employee offboarding: ends a person's membership and everything managed through KeyRelay.
 *
 * - Membership is closed with a conditional update, so the person is locked out of the workspace at once.
 * - Local access (vault, gateway) is revoked immediately, and gateway keys stop working.
 * - Provider-side access (GitHub) starts removal. It is reported as "pending" until GitHub confirms.
 * - Open requests are cancelled and the person stops being a department manager.
 * - Running it again is safe and finishes any leftover work, so a half-finished offboarding can be retried.
 *
 * The result says exactly what was done and what still needs confirmation, instead of claiming everything is clean.
 */
import type { Types } from 'mongoose';
import { conflict, notFound } from '../../shared/errors.js';
import type { Actor } from '../../shared/requestContext.js';
import { recordAudit } from '../audit/audit.service.js';
import { DepartmentModel } from '../departments/department.model.js';
import { VirtualKeyModel } from '../gateway/virtualKey.model.js';
import { AccessGrantModel, type GrantStatus } from '../grants/accessGrant.model.js';
import { beginProviderRevocation } from '../grants/directAccess.js';
import { AccessRequestModel, OPEN_REQUEST_STATUSES } from '../requests/accessRequest.model.js';
import { MembershipModel } from './membership.model.js';

export interface OffboardingResult {
  alreadyOffboarded: boolean;
  revokedNow: number;
  awaitingProviderConfirmation: number;
  cancelledRequests: number;
  stoppedManaging: number;
}

export async function offboardMember(
  actor: Actor,
  targetUserId: Types.ObjectId,
): Promise<OffboardingResult> {
  const { organizationId } = actor;
  const membership = await MembershipModel.findOne({ organizationId, userId: targetUserId });
  if (!membership) throw notFound('Member');
  if (targetUserId.equals(actor.userId))
    throw conflict('You cannot offboard yourself. Ask another admin.');

  if (membership.status === 'active' && membership.role === 'admin') {
    const otherAdmins = await MembershipModel.countDocuments({
      organizationId,
      role: 'admin',
      status: 'active',
      userId: { $ne: targetUserId },
    });
    if (otherAdmins === 0) throw conflict('An organization must keep at least one admin.');
  }

  const alreadyOffboarded = membership.status === 'offboarded';
  if (!alreadyOffboarded) {
    await MembershipModel.updateOne(
      { _id: membership._id, status: 'active' },
      { status: 'offboarded' },
    );
  }

  const now = new Date();
  const live: GrantStatus[] = ['approved', 'provisioning', 'active'];

  // Local access ends immediately: nothing outside KeyRelay needs to confirm it.
  const local = await AccessGrantModel.updateMany(
    { organizationId, userId: targetUserId, mechanism: { $ne: 'direct' }, status: { $in: live } },
    {
      status: 'revoked',
      isLive: false,
      revokedAt: now,
      revokedBy: actor.userId,
      revocationReason: 'Offboarded',
    },
  );
  await VirtualKeyModel.updateMany(
    { organizationId, userId: targetUserId, status: 'active' },
    { status: 'revoked', revokedAt: now, revokedBy: actor.userId },
  );

  // Provider-side access starts removal and is closed only after the provider confirms.
  const direct = await AccessGrantModel.find({
    organizationId,
    userId: targetUserId,
    mechanism: 'direct',
    status: { $in: live },
  })
    .select('_id')
    .lean();
  let awaiting = 0;
  for (const grant of direct) {
    if (await beginProviderRevocation(grant._id, 'offboarded', now)) {
      awaiting += 1;
      await AccessGrantModel.updateOne(
        { _id: grant._id },
        { revokedBy: actor.userId, revocationReason: 'Offboarded' },
      );
    }
  }
  const stillPending = await AccessGrantModel.countDocuments({
    organizationId,
    userId: targetUserId,
    mechanism: 'direct',
    status: 'revocation_pending',
  });

  const cancelled = await AccessRequestModel.updateMany(
    { organizationId, requesterId: targetUserId, status: { $in: OPEN_REQUEST_STATUSES } },
    { status: 'cancelled', isOpen: false },
  );
  const managing = await DepartmentModel.updateMany(
    { organizationId, managerIds: targetUserId },
    { $pull: { managerIds: targetUserId } },
  );

  const result: OffboardingResult = {
    alreadyOffboarded,
    revokedNow: local.modifiedCount,
    awaitingProviderConfirmation: stillPending,
    cancelledRequests: cancelled.modifiedCount,
    stoppedManaging: managing.modifiedCount,
  };
  if (!alreadyOffboarded || awaiting > 0 || local.modifiedCount > 0) {
    await recordAudit({
      organizationId,
      actorUserId: actor.userId,
      action: alreadyOffboarded ? 'member.offboarding_rerun' : 'member.offboarded',
      targetType: 'user',
      targetId: targetUserId,
      metadata: { ...result },
      ip: actor.ip,
    });
  }
  return result;
}
