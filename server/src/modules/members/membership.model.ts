/**
 * Membership links a user to an organization with a role and optional department.
 * One membership per user per organization is enforced by a unique index.
 */
import { Schema, model, type Types } from 'mongoose';
import { ROLES, type Role } from '../../shared/permissions.js';

export const MEMBERSHIP_STATUSES = ['active', 'offboarded'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export interface MembershipRecord {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  role: Role;
  status: MembershipStatus;
  departmentId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const membershipSchema = new Schema<MembershipRecord>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ROLES, required: true },
    status: { type: String, enum: MEMBERSHIP_STATUSES, default: 'active', required: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
  },
  { timestamps: true },
);
membershipSchema.index({ organizationId: 1, userId: 1 }, { unique: true });
membershipSchema.index({ userId: 1, status: 1 });

export const MembershipModel = model<MembershipRecord>('Membership', membershipSchema);
