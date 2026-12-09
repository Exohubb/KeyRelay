/**
 * In-app notifications. Creating one never fails the action that caused it: a notification problem
 * is logged and the main operation continues.
 */
import type { Types } from 'mongoose';
import { logger } from '../../shared/logger.js';
import { toSkipLimit, type PaginationQuery } from '../../shared/pagination.js';
import { DepartmentModel } from '../departments/department.model.js';
import { MembershipModel } from '../members/membership.model.js';
import { NotificationModel, type NotificationType } from './notification.model.js';

export interface NewNotification {
  organizationId: Types.ObjectId;
  userIds: Types.ObjectId[];
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
}

export async function notify(input: NewNotification): Promise<void> {
  const unique = [...new Map(input.userIds.map((id) => [id.toString(), id])).values()];
  if (unique.length === 0) return;
  try {
    await NotificationModel.insertMany(
      unique.map((userId) => ({
        organizationId: input.organizationId,
        userId,
        type: input.type,
        title: input.title,
        body: input.body ?? '',
        link: input.link ?? '',
      })),
    );
  } catch (error) {
    logger.error({ err: error, type: input.type }, 'Failed to create notifications');
  }
}

export async function adminIds(organizationId: Types.ObjectId): Promise<Types.ObjectId[]> {
  const admins = await MembershipModel.find({ organizationId, role: 'admin', status: 'active' })
    .select('userId')
    .lean();
  return admins.map((m) => m.userId);
}

/** People who can decide a person's request: every admin, and managers of the requester's department. */
export async function reviewerIdsFor(
  organizationId: Types.ObjectId,
  requesterId: Types.ObjectId,
): Promise<Types.ObjectId[]> {
  const membership = await MembershipModel.findOne({
    organizationId,
    userId: requesterId,
    status: 'active',
  }).lean();
  const [admins, department] = await Promise.all([
    adminIds(organizationId),
    membership?.departmentId
      ? DepartmentModel.findOne({ _id: membership.departmentId, organizationId }).lean()
      : null,
  ]);
  return [...admins, ...(department?.managerIds ?? [])].filter((id) => !id.equals(requesterId));
}

export async function listNotifications(
  organizationId: Types.ObjectId,
  userId: Types.ObjectId,
  query: PaginationQuery,
) {
  const filter = { organizationId, userId };
  const { skip, limit } = toSkipLimit(query);
  const [items, total, unread] = await Promise.all([
    NotificationModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    NotificationModel.countDocuments(filter),
    NotificationModel.countDocuments({ ...filter, readAt: null }),
  ]);
  return {
    items: items.map((n) => ({
      id: n._id.toString(),
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      read: Boolean(n.readAt),
      createdAt: n.createdAt,
    })),
    total,
    unread,
  };
}

export async function countUnread(
  organizationId: Types.ObjectId,
  userId: Types.ObjectId,
): Promise<number> {
  return NotificationModel.countDocuments({ organizationId, userId, readAt: null });
}

/** Marks the given notifications (or all of the person's) as read. Others' notifications are untouched. */
export async function markRead(
  organizationId: Types.ObjectId,
  userId: Types.ObjectId,
  ids?: string[],
): Promise<void> {
  await NotificationModel.updateMany(
    { organizationId, userId, readAt: null, ...(ids ? { _id: { $in: ids } } : {}) },
    { readAt: new Date() },
  );
}
