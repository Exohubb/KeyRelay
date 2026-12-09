/**
 * In-app notification for one person in one organization.
 */
import { Schema, model, type Types } from 'mongoose';

export const NOTIFICATION_TYPES = [
  'request_submitted',
  'request_approved',
  'request_rejected',
  'request_info_requested',
  'request_replied',
  'access_active',
  'access_expiring',
  'access_expired',
  'access_revoked',
  'provisioning_failed',
  'revocation_stalled',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationRecord {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  type: NotificationType;
  title: string;
  body: string;
  /** Path inside the workspace, for example "approvals". */
  link: string;
  readAt?: Date | null;
  createdAt: Date;
}

const notificationSchema = new Schema<NotificationRecord>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, maxlength: 140 },
    body: { type: String, default: '', maxlength: 400 },
    link: { type: String, default: '', maxlength: 100 },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
notificationSchema.index({ organizationId: 1, userId: 1, readAt: 1, createdAt: -1 });

export const NotificationModel = model<NotificationRecord>('Notification', notificationSchema);
