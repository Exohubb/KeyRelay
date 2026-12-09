/**
 * Searchable, read-only view of the audit log for admins.
 * Free-text search matches the action, resource and names stored with each event, and the actor's
 * name or email. Filters combine with AND.
 */
import type { Types } from 'mongoose';
import { toSkipLimit, type PaginationQuery } from '../../shared/pagination.js';
import { escapeRegex } from '../../shared/regex.js';
import { UserModel } from '../users/user.model.js';
import { AuditLogModel } from './auditLog.model.js';

export interface AuditQuery extends PaginationQuery {
  search?: string | undefined;
  /** Exact action ("grant.revoked") or a prefix ending in a dot ("grant."). */
  action?: string | undefined;
  actorId?: string | undefined;
  from?: Date | undefined;
  to?: Date | undefined;
}

export async function searchAudit(organizationId: Types.ObjectId, query: AuditQuery) {
  const filter: Record<string, unknown> = { organizationId };
  const and: Record<string, unknown>[] = [];

  if (query.action) {
    filter.action = query.action.endsWith('.')
      ? { $regex: `^${escapeRegex(query.action)}` }
      : query.action;
  }
  if (query.actorId) filter.actorUserId = query.actorId;
  if (query.from || query.to) {
    filter.createdAt = {
      ...(query.from ? { $gte: query.from } : {}),
      ...(query.to ? { $lte: query.to } : {}),
    };
  }
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    const people = await UserModel.find({ $or: [{ name: pattern }, { email: pattern }] })
      .select('_id')
      .lean();
    and.push({
      $or: [
        { action: pattern },
        { targetType: pattern },
        { 'metadata.resource': pattern },
        { 'metadata.name': pattern },
        { 'metadata.email': pattern },
        { actorUserId: { $in: people.map((p) => p._id) } },
      ],
    });
  }
  if (and.length > 0) filter.$and = and;

  const { skip, limit } = toSkipLimit(query);
  const [events, total] = await Promise.all([
    AuditLogModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLogModel.countDocuments(filter),
  ]);

  const actors = await UserModel.find({
    _id: { $in: events.flatMap((e) => (e.actorUserId ? [e.actorUserId] : [])) },
  })
    .select('name email')
    .lean();
  const actorById = new Map(actors.map((a) => [a._id.toString(), a]));

  return {
    total,
    items: events.map((event) => ({
      id: event._id.toString(),
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId?.toString() ?? null,
      actor: event.actorUserId
        ? {
            id: event.actorUserId.toString(),
            name: actorById.get(event.actorUserId.toString())?.name ?? 'Unknown user',
          }
        : { id: null, name: 'KeyRelay (automatic)' },
      metadata: event.metadata,
      ip: event.ip ?? null,
      createdAt: event.createdAt,
    })),
  };
}
