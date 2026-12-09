/**
 * Invitation to join an organization. The raw token is shown once to the inviter;
 * only its hash is stored. A partial unique index allows one pending invitation per email.
 */
import { Schema, model, type Types } from 'mongoose';
import { ROLES, type Role } from '../../shared/permissions.js';

export const INVITATION_STATUSES = ['pending', 'accepted', 'revoked', 'expired'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export interface InvitationRecord {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  email: string;
  role: Role;
  departmentId?: Types.ObjectId | null;
  tokenHash: string;
  status: InvitationStatus;
  invitedBy: Types.ObjectId;
  expiresAt: Date;
  acceptedBy?: Types.ObjectId;
  acceptedAt?: Date;
  createdAt: Date;
}

const invitationSchema = new Schema<InvitationRecord>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    role: { type: String, enum: ROLES, required: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    tokenHash: { type: String, required: true, unique: true },
    status: { type: String, enum: INVITATION_STATUSES, default: 'pending', required: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    acceptedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    acceptedAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
invitationSchema.index(
  { organizationId: 1, email: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } },
);

export const InvitationModel = model<InvitationRecord>('Invitation', invitationSchema);
