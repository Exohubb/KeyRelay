/**
 * Access grant: a person's approved access to one resource, with its lifecycle state.
 *
 * `isLive` is true while the grant occupies the person's single slot for the resource. A partial
 * unique index on it guarantees one live grant per person and resource, even when approvals race.
 */
import { Schema, model, type Types } from 'mongoose';
import { ACCESS_MECHANISMS, type AccessMechanism } from '../resources/resource.constants.js';

export const GRANT_STATUSES = [
  'approved',
  'provisioning',
  'active',
  'expired',
  'revocation_pending',
  'revoked',
  'failed',
] as const;
export type GrantStatus = (typeof GRANT_STATUSES)[number];

/** Statuses in which a grant still counts as the person's current access. */
export const LIVE_GRANT_STATUSES: readonly GrantStatus[] = [
  'approved',
  'provisioning',
  'active',
  'revocation_pending',
];

export interface AccessGrantRecord {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  resourceId: Types.ObjectId;
  userId: Types.ObjectId;
  requestId: Types.ObjectId;
  permissionLevel: string;
  mechanism: AccessMechanism;
  status: GrantStatus;
  isLive: boolean;
  expiresAt: Date;
  /** Gateway limits for this person. Set from the resource policy, optionally lowered by the approver. */
  usageLimits?: { requestsPerMinute: number; dailyRequestLimit: number };
  grantedBy: Types.ObjectId;
  revokedBy?: Types.ObjectId;
  revokedAt?: Date;
  revocationReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const accessGrantSchema = new Schema<AccessGrantRecord>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    resourceId: { type: Schema.Types.ObjectId, ref: 'Resource', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    requestId: { type: Schema.Types.ObjectId, ref: 'AccessRequest', required: true, unique: true },
    permissionLevel: { type: String, required: true },
    mechanism: { type: String, enum: ACCESS_MECHANISMS, required: true },
    status: { type: String, enum: GRANT_STATUSES, required: true },
    isLive: { type: Boolean, required: true },
    expiresAt: { type: Date, required: true },
    usageLimits: {
      type: new Schema({ requestsPerMinute: Number, dailyRequestLimit: Number }, { _id: false }),
      default: undefined,
    },
    grantedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    revokedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    revokedAt: Date,
    revocationReason: { type: String, maxlength: 500 },
  },
  { timestamps: true },
);
accessGrantSchema.index(
  { organizationId: 1, userId: 1, resourceId: 1 },
  { unique: true, partialFilterExpression: { isLive: true } },
);
accessGrantSchema.index({ organizationId: 1, status: 1, expiresAt: 1 });
accessGrantSchema.index({ organizationId: 1, userId: 1, createdAt: -1 });

export const AccessGrantModel = model<AccessGrantRecord>('AccessGrant', accessGrantSchema);
