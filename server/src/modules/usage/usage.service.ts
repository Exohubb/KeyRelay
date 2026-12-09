/**
 * Usage reporting built from gateway usage records: personal usage for everyone, and per-person
 * totals for admins and managers (managers see their team only).
 */
import type { Types } from 'mongoose';
import type { Actor } from '../../shared/requestContext.js';
import { getManagedUserIds } from '../requests/reviewScope.js';
import { ResourceModel } from '../resources/resource.model.js';
import { UserModel } from '../users/user.model.js';
import { UsageRecordModel } from './usageRecord.model.js';

const DAY_MS = 86_400_000;
const since = (days: number) => new Date(Date.now() - days * DAY_MS);

interface Totals {
  requests: number;
  tokens: number;
  errors: number;
}

const totalsStage = {
  requests: { $sum: 1 },
  tokens: { $sum: { $ifNull: ['$totalTokens', 0] } },
  errors: { $sum: { $cond: [{ $eq: ['$outcome', 'ok'] }, 0, 1] } },
};

/** Fills days without activity with zeros so charts show a continuous range. */
function fillDays(days: number, found: Map<string, Totals>) {
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(Date.now() - (days - 1 - index) * DAY_MS).toISOString().slice(0, 10);
    return { date, ...(found.get(date) ?? { requests: 0, tokens: 0, errors: 0 }) };
  });
}

async function summarize(match: Record<string, unknown>, days: number) {
  const [daily, byResource] = await Promise.all([
    UsageRecordModel.aggregate<{ _id: string } & Totals>([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
          ...totalsStage,
        },
      },
    ]),
    UsageRecordModel.aggregate<{ _id: Types.ObjectId } & Totals>([
      { $match: match },
      { $group: { _id: '$resourceId', ...totalsStage } },
      { $sort: { requests: -1 } },
    ]),
  ]);

  const resources = await ResourceModel.find({ _id: { $in: byResource.map((row) => row._id) } })
    .select('name')
    .lean();
  const nameById = new Map(resources.map((r) => [r._id.toString(), r.name]));

  return {
    days: fillDays(
      days,
      new Map(
        daily.map(({ _id, requests, tokens, errors }) => [_id, { requests, tokens, errors }]),
      ),
    ),
    byResource: byResource.map((row) => ({
      resourceId: row._id.toString(),
      name: nameById.get(row._id.toString()) ?? 'Deleted resource',
      requests: row.requests,
      tokens: row.tokens,
      errors: row.errors,
    })),
  };
}

export const getMyUsage = (actor: Actor, days: number) =>
  summarize(
    {
      organizationId: actor.organizationId,
      userId: actor.userId,
      createdAt: { $gte: since(days) },
    },
    days,
  );

/** Per-person totals. Admins see everyone, managers only the departments they manage. */
export async function getTeamUsage(actor: Actor, days: number) {
  const scope =
    actor.role === 'admin' ? null : await getManagedUserIds(actor.organizationId, actor.userId);
  const match = {
    organizationId: actor.organizationId,
    createdAt: { $gte: since(days) },
    ...(scope ? { userId: { $in: scope } } : {}),
  };

  const rows = await UsageRecordModel.aggregate<{ _id: Types.ObjectId; lastUsedAt: Date } & Totals>(
    [
      { $match: match },
      { $group: { _id: '$userId', ...totalsStage, lastUsedAt: { $max: '$createdAt' } } },
      { $sort: { requests: -1 } },
      { $limit: 100 },
    ],
  );
  const users = await UserModel.find({ _id: { $in: rows.map((row) => row._id) } })
    .select('name email')
    .lean();
  const userById = new Map(users.map((u) => [u._id.toString(), u]));

  return {
    summary: await summarize(match, days),
    byUser: rows.map((row) => ({
      userId: row._id.toString(),
      name: userById.get(row._id.toString())?.name ?? 'Unknown user',
      email: userById.get(row._id.toString())?.email ?? '',
      requests: row.requests,
      tokens: row.tokens,
      errors: row.errors,
      lastUsedAt: row.lastUsedAt,
    })),
  };
}
