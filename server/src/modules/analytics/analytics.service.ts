/**
 * Workspace analytics for admins and managers, computed from real records. Managers see only the
 * people in the departments they manage.
 */
import type { Types } from 'mongoose';
import type { Actor } from '../../shared/requestContext.js';
import { AccessGrantModel } from '../grants/accessGrant.model.js';
import { AccessRequestModel } from '../requests/accessRequest.model.js';
import { getManagedUserIds } from '../requests/reviewScope.js';
import { ResourceModel } from '../resources/resource.model.js';
import { UsageRecordModel } from '../usage/usageRecord.model.js';

const DAY_MS = 86_400_000;

export async function getOverviewAnalytics(actor: Actor) {
  const now = new Date();
  const scope: Types.ObjectId[] | null =
    actor.role === 'admin' ? null : await getManagedUserIds(actor.organizationId, actor.userId);
  const people = scope ? { userId: { $in: scope } } : {};
  const requesters = scope ? { requesterId: { $in: scope } } : {};
  const org = { organizationId: actor.organizationId };
  const monthAgo = new Date(now.getTime() - 30 * DAY_MS);

  const [
    activeByMechanism,
    expiringSoon,
    needsAttention,
    requestStatuses,
    decisionTimes,
    topResources,
    resourceCounts,
    usageByDay,
  ] = await Promise.all([
    AccessGrantModel.aggregate<{ _id: string; count: number }>([
      { $match: { ...org, ...people, status: 'active', expiresAt: { $gt: now } } },
      { $group: { _id: '$mechanism', count: { $sum: 1 } } },
    ]),
    AccessGrantModel.countDocuments({
      ...org,
      ...people,
      status: 'active',
      expiresAt: { $gt: now, $lte: new Date(now.getTime() + 7 * DAY_MS) },
    }),
    AccessGrantModel.countDocuments({
      ...org,
      ...people,
      $or: [{ status: 'failed' }, { 'sync.stalled': true }],
    }),
    AccessRequestModel.aggregate<{ _id: string; count: number }>([
      { $match: { ...org, ...requesters, createdAt: { $gte: monthAgo } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    AccessRequestModel.aggregate<{ averageMs: number | null }>([
      {
        $match: {
          ...org,
          ...requesters,
          createdAt: { $gte: monthAgo },
          status: { $in: ['approved', 'rejected'] },
          'decision.automatic': { $ne: true },
          'decision.decidedAt': { $exists: true },
        },
      },
      {
        $group: {
          _id: null,
          averageMs: { $avg: { $subtract: ['$decision.decidedAt', '$createdAt'] } },
        },
      },
    ]),
    AccessGrantModel.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { ...org, ...people, status: 'active', expiresAt: { $gt: now } } },
      { $group: { _id: '$resourceId', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
    ]),
    ResourceModel.aggregate<{ _id: null; total: number; unready: number; rejected: number }>([
      { $match: { ...org, status: 'active' } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          rejected: { $sum: { $cond: [{ $ifNull: ['$credentialRejectedAt', false] }, 1, 0] } },
          unready: { $sum: 0 },
        },
      },
    ]),
    UsageRecordModel.aggregate<{ _id: string; requests: number; tokens: number }>([
      { $match: { ...org, ...people, createdAt: { $gte: new Date(now.getTime() - 7 * DAY_MS) } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
          requests: { $sum: 1 },
          tokens: { $sum: { $ifNull: ['$totalTokens', 0] } },
        },
      },
    ]),
  ]);

  const resources = await ResourceModel.find({ _id: { $in: topResources.map((r) => r._id) } })
    .select('name')
    .lean();
  const nameById = new Map(resources.map((r) => [r._id.toString(), r.name]));
  const statusCount = (status: string) => requestStatuses.find((s) => s._id === status)?.count ?? 0;
  const decided = statusCount('approved') + statusCount('rejected');
  const usageMap = new Map(usageByDay.map((d) => [d._id, d]));

  return {
    scope: scope ? 'team' : 'workspace',
    activeAccess: {
      total: activeByMechanism.reduce((sum, row) => sum + row.count, 0),
      byMechanism: Object.fromEntries(activeByMechanism.map((row) => [row._id, row.count])),
    },
    expiringWithin7Days: expiringSoon,
    needsAttention,
    requestsLast30Days: {
      total: requestStatuses.reduce((sum, row) => sum + row.count, 0),
      pending: statusCount('pending') + statusCount('needs_info'),
      approved: statusCount('approved'),
      rejected: statusCount('rejected'),
      approvalRate: decided === 0 ? null : statusCount('approved') / decided,
      averageDecisionHours:
        decisionTimes[0]?.averageMs == null ? null : decisionTimes[0].averageMs / 3_600_000,
    },
    topResources: topResources.map((row) => ({
      resourceId: row._id.toString(),
      name: nameById.get(row._id.toString()) ?? 'Deleted resource',
      activeGrants: row.count,
    })),
    resourcesNeedingCredentialFix: resourceCounts[0]?.rejected ?? 0,
    gatewayUsage: Array.from({ length: 7 }, (_, index) => {
      const date = new Date(now.getTime() - (6 - index) * DAY_MS).toISOString().slice(0, 10);
      return {
        date,
        requests: usageMap.get(date)?.requests ?? 0,
        tokens: usageMap.get(date)?.tokens ?? 0,
      };
    }),
  };
}
