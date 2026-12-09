/**
 * Grant lifecycle operations: create from an approved request, extend on renewal, revoke, and look up
 * the grant that currently allows access. All writes are conditional so retries and races are safe.
 */
import type { Types } from 'mongoose';
import { conflict, notFound } from '../../shared/errors.js';
import { escapeRegex } from '../../shared/regex.js';
import { toSkipLimit, type PaginationQuery } from '../../shared/pagination.js';
import type { Actor } from '../../shared/requestContext.js';
import { recordAudit } from '../audit/audit.service.js';
import { getManagedUserIds } from '../requests/reviewScope.js';
import { ResourceModel, type ResourceRecord } from '../resources/resource.model.js';
import { revokeKeysForGrant } from '../gateway/virtualKeys.service.js';
import { beginProviderRevocation } from './directAccess.js';
import { UserModel } from '../users/user.model.js';
import {
  AccessGrantModel,
  LIVE_GRANT_STATUSES,
  type AccessGrantRecord,
} from './accessGrant.model.js';
import { addHours, effectiveGrantStatus } from './grantLifecycle.js';

/** Marks grants whose time ran out as expired, freeing the person's slot for a new grant. */
export async function expireStaleGrants(
  organizationId: Types.ObjectId,
  userId: Types.ObjectId,
  resourceId: Types.ObjectId,
): Promise<void> {
  await AccessGrantModel.updateMany(
    {
      organizationId,
      userId,
      resourceId,
      isLive: true,
      // Provider-side (direct) grants are closed by the worker after the provider confirms removal.
      mechanism: { $ne: 'direct' },
      status: { $in: ['approved', 'provisioning', 'active'] },
      expiresAt: { $lte: new Date() },
    },
    { status: 'expired', isLive: false },
  );
}

/** Returns the grant that allows the user to use the resource right now, or null. */
export function findUsableGrant(
  organizationId: Types.ObjectId,
  userId: Types.ObjectId,
  resourceId: Types.ObjectId,
) {
  return AccessGrantModel.findOne({
    organizationId,
    userId,
    resourceId,
    status: 'active',
    expiresAt: { $gt: new Date() },
  }).lean();
}

export async function findLiveGrant(
  organizationId: Types.ObjectId,
  userId: Types.ObjectId,
  resourceId: Types.ObjectId,
) {
  await expireStaleGrants(organizationId, userId, resourceId);
  return AccessGrantModel.findOne({ organizationId, userId, resourceId, isLive: true }).lean();
}

interface NewGrantInput {
  request: { _id: Types.ObjectId; organizationId: Types.ObjectId; requesterId: Types.ObjectId };
  resource: Pick<ResourceRecord, '_id' | 'mechanism' | 'gateway'>;
  /** GitHub username for direct access. */
  externalUser?: string | undefined;
  permissionLevel: string;
  /** Optional approver-chosen daily cap for gateway resources, never above the resource maximum. */
  dailyRequestLimit?: number | undefined;
  durationHours: number;
  grantedBy: Types.ObjectId;
}

/** Gateway limits for a grant: the resource defaults, with the daily cap optionally lowered. */
export function usageLimitsFor(
  resource: Pick<ResourceRecord, 'gateway'>,
  dailyRequestLimit?: number,
): { requestsPerMinute: number; dailyRequestLimit: number } | undefined {
  if (!resource.gateway) return undefined;
  return {
    requestsPerMinute: resource.gateway.requestsPerMinute,
    dailyRequestLimit: Math.min(
      dailyRequestLimit ?? resource.gateway.dailyRequestLimit,
      resource.gateway.dailyRequestLimit,
    ),
  };
}

/** Creates the grant for an approved request. Retrying the same request returns the same grant. */
export async function createGrant(input: NewGrantInput) {
  const { request, resource } = input;
  await expireStaleGrants(request.organizationId, request.requesterId, resource._id);
  try {
    return await AccessGrantModel.create({
      organizationId: request.organizationId,
      resourceId: resource._id,
      userId: request.requesterId,
      requestId: request._id,
      permissionLevel: input.permissionLevel,
      mechanism: resource.mechanism,
      // Vault and gateway access is delivered by KeyRelay itself, so it is active immediately.
      // Direct access waits for the provider (GitHub) to confirm before it counts as active.
      status: resource.mechanism === 'direct' ? 'provisioning' : 'active',
      ...(resource.mechanism === 'direct'
        ? {
            externalUser: input.externalUser,
            sync: { phase: 'provision', attempts: 0, nextAttemptAt: new Date() },
          }
        : {}),
      usageLimits: usageLimitsFor(resource, input.dailyRequestLimit),
      isLive: true,
      expiresAt: addHours(new Date(), input.durationHours),
      grantedBy: input.grantedBy,
    });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    const existing = await AccessGrantModel.findOne({ requestId: request._id });
    if (existing) return existing;
    throw conflict('This person already has access to this resource.');
  }
}

/** Extends a live grant. The new term starts now and never ends earlier than the current one. */
export async function extendGrant(
  organizationId: Types.ObjectId,
  grantId: Types.ObjectId,
  durationHours: number,
  permissionLevel: string,
  usageLimits?: { requestsPerMinute: number; dailyRequestLimit: number },
) {
  const now = new Date();
  const current = await AccessGrantModel.findOne({
    _id: grantId,
    organizationId,
    status: 'active',
    expiresAt: { $gt: now },
  });
  if (!current) throw conflict('This access is no longer active, so it cannot be renewed.');

  const newExpiry = new Date(
    Math.max(current.expiresAt.getTime(), addHours(now, durationHours).getTime()),
  );
  const extended = await AccessGrantModel.findOneAndUpdate(
    { _id: grantId, status: 'active', expiresAt: { $gt: now } },
    {
      expiresAt: newExpiry,
      permissionLevel,
      ...(usageLimits ? { usageLimits } : {}),
      // A renewed grant deserves a fresh "ending soon" warning.
      $unset: { notifiedExpiringAt: '' },
    },
    { returnDocument: 'after' },
  );
  if (!extended) throw conflict('This access is no longer active, so it cannot be renewed.');
  return extended;
}

/** Limits grant visibility: admins see every grant, managers only their team's. */
async function visibleUserIds(actor: Actor): Promise<Types.ObjectId[] | null> {
  return actor.role === 'admin' ? null : getManagedUserIds(actor.organizationId, actor.userId);
}

export interface GrantListQuery extends PaginationQuery {
  status?: 'current' | 'active' | 'ending' | 'expired' | 'revoked' | undefined;
  search?: string | undefined;
}

function statusFilter(status: GrantListQuery['status'], now: Date): Record<string, unknown> {
  if (status === 'active') return { status: 'active', expiresAt: { $gt: now } };
  // Provider-side access that is overdue or being removed may still exist until the provider confirms.
  const ending = {
    $or: [
      { status: 'revocation_pending' },
      {
        mechanism: 'direct',
        status: { $in: ['provisioning', 'active'] },
        expiresAt: { $lte: now },
      },
    ],
  };
  if (status === 'ending') return ending;
  if (status === 'current') {
    return { $or: [{ status: 'active', expiresAt: { $gt: now } }, ...ending.$or] };
  }
  if (status === 'revoked') return { status: 'revoked' };
  if (status === 'expired') {
    return {
      $or: [
        { status: 'expired' },
        {
          mechanism: { $ne: 'direct' },
          status: { $in: ['approved', 'provisioning', 'active'] },
          expiresAt: { $lte: now },
        },
      ],
    };
  }
  return {};
}

export async function presentGrants(grants: AccessGrantRecord[]) {
  const [resources, users] = await Promise.all([
    ResourceModel.find({ _id: { $in: grants.map((g) => g.resourceId) } })
      .select('name category provider policy direct')
      .lean(),
    UserModel.find({ _id: { $in: grants.map((g) => g.userId) } })
      .select('name email')
      .lean(),
  ]);
  const resourceById = new Map(resources.map((r) => [r._id.toString(), r]));
  const userById = new Map(users.map((u) => [u._id.toString(), u]));
  const now = new Date();

  return grants.map((grant) => ({
    id: grant._id.toString(),
    resource: {
      id: grant.resourceId.toString(),
      name: resourceById.get(grant.resourceId.toString())?.name ?? 'Deleted resource',
      provider: resourceById.get(grant.resourceId.toString())?.provider ?? null,
      maxDurationHours: resourceById.get(grant.resourceId.toString())?.policy.maxDurationHours ?? 0,
      githubRepo: ((direct) => (direct ? `${direct.owner}/${direct.repo}` : null))(
        resourceById.get(grant.resourceId.toString())?.direct,
      ),
    },
    user: {
      id: grant.userId.toString(),
      name: userById.get(grant.userId.toString())?.name ?? 'Unknown user',
      email: userById.get(grant.userId.toString())?.email ?? '',
    },
    permissionLevel: grant.permissionLevel,
    mechanism: grant.mechanism,
    externalUser: grant.externalUser ?? null,
    syncError: grant.sync?.lastError ?? null,
    stalled: grant.sync?.stalled ?? false,
    status: effectiveGrantStatus(grant, now),
    expiresAt: grant.expiresAt,
    createdAt: grant.createdAt,
    revokedAt: grant.revokedAt ?? null,
    revocationReason: grant.revocationReason ?? null,
  }));
}

export async function listGrants(actor: Actor, query: GrantListQuery) {
  const now = new Date();
  const filter: Record<string, unknown> = {
    organizationId: actor.organizationId,
    ...statusFilter(query.status, now),
  };

  const scope = await visibleUserIds(actor);
  if (scope) filter.userId = { $in: scope };

  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    const [users, resources] = await Promise.all([
      UserModel.find({ $or: [{ name: pattern }, { email: pattern }] })
        .select('_id')
        .lean(),
      ResourceModel.find({ organizationId: actor.organizationId, name: pattern })
        .select('_id')
        .lean(),
    ]);
    const matchingUsers = users.map((u) => u._id);
    const andClauses = [
      {
        $or: [
          { userId: { $in: matchingUsers } },
          { resourceId: { $in: resources.map((r) => r._id) } },
        ],
      },
    ];
    filter.$and = [...((filter.$and as unknown[] | undefined) ?? []), ...andClauses];
  }

  const { skip, limit } = toSkipLimit(query);
  const [grants, total] = await Promise.all([
    AccessGrantModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AccessGrantModel.countDocuments(filter),
  ]);
  return { items: await presentGrants(grants), total };
}

export async function listMyGrants(actor: Actor, status: GrantListQuery['status']) {
  const filter = {
    organizationId: actor.organizationId,
    userId: actor.userId,
    ...statusFilter(status, new Date()),
  };
  const grants = await AccessGrantModel.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  return presentGrants(grants);
}

/**
 * Revokes a live grant. Admins may revoke any grant; managers only their team's.
 * Revoking an already revoked grant succeeds without changes, so retries are safe.
 */
/**
 * Starts removal of provider-side access. The grant becomes "revocation pending" and only the
 * worker, after the provider confirms the person is gone, marks it revoked.
 */
async function revokeDirectGrant(
  actor: Actor,
  grant: AccessGrantRecord,
  reason: string | undefined,
) {
  if (grant.status === 'revoked' || grant.status === 'expired') return grant;
  const started = await beginProviderRevocation(grant._id, 'revoked');
  const current = started ?? (await AccessGrantModel.findById(grant._id));
  if (!current) throw notFound('Access grant');
  if (started) {
    await AccessGrantModel.updateOne(
      { _id: grant._id },
      { revokedBy: actor.userId, ...(reason ? { revocationReason: reason } : {}) },
    );
    await revokeKeysForGrant(grant._id, actor.userId);
    await recordAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.userId,
      action: 'grant.revocation_requested',
      targetType: 'grant',
      targetId: grant._id,
      metadata: {
        userId: grant.userId.toString(),
        resourceId: grant.resourceId.toString(),
        reason,
      },
      ip: actor.ip,
    });
  }
  return (await AccessGrantModel.findById(grant._id)) ?? current;
}

export async function revokeGrant(actor: Actor, grantId: string, reason: string | undefined) {
  const scope = await visibleUserIds(actor);
  const scopeFilter = scope ? { userId: { $in: scope } } : {};
  const now = new Date();

  const target = await AccessGrantModel.findOne({
    _id: grantId,
    organizationId: actor.organizationId,
    ...scopeFilter,
  }).lean();
  if (!target) throw notFound('Access grant');
  if (target.mechanism === 'direct') return revokeDirectGrant(actor, target, reason);

  const revoked = await AccessGrantModel.findOneAndUpdate(
    {
      _id: grantId,
      organizationId: actor.organizationId,
      ...scopeFilter,
      status: { $in: LIVE_GRANT_STATUSES.filter((s) => s !== 'revocation_pending') },
      expiresAt: { $gt: now },
    },
    {
      status: 'revoked',
      isLive: false,
      revokedBy: actor.userId,
      revokedAt: now,
      ...(reason ? { revocationReason: reason } : {}),
    },
    { returnDocument: 'after' },
  );

  if (!revoked) {
    const existing = await AccessGrantModel.findOne({
      _id: grantId,
      organizationId: actor.organizationId,
      ...scopeFilter,
    }).lean();
    if (!existing) throw notFound('Access grant');
    if (existing.status === 'revoked') return existing;
    throw conflict('This access has already expired.');
  }

  // The grant is the source of truth, but disabling the key as well makes the change visible in key lists.
  await revokeKeysForGrant(revoked._id, actor.userId);
  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: 'grant.revoked',
    targetType: 'grant',
    targetId: revoked._id,
    metadata: {
      userId: revoked.userId.toString(),
      resourceId: revoked.resourceId.toString(),
      reason,
    },
    ip: actor.ip,
  });
  return revoked;
}
