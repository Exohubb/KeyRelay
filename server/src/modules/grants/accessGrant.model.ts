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

export interface GrantSync {
  phase: 'provision' | 'revoke';
  attempts: number;
  /** The worker handles this grant once this time has passed. */
  nextAttemptAt: Date;
  lastError?: string;
  /** GitHub invitation id while waiting for the person to accept. */
  invitationId?: number;
  endReason?: 'expired' | 'revoked' | 'offboarded';
  /** True when removal keeps failing and someone should look at it. */
  stalled?: boolean;
}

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
  /** Provider-side state for direct access. Local grants (vault, gateway) never use it. */
  sync?: GrantSync;
  /** The external account the access was provisioned for (GitHub username). */
  externalUser?: string;
  notifiedExpiringAt?: Date;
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
    sync: {
      type: new Schema(
        {
          phase: { type: String, enum: ['provision', 'revoke'], required: true },
          attempts: { type: Number, default: 0 },
          nextAttemptAt: { type: Date, required: true },
          lastError: String,
          invitationId: Number,
          endReason: { type: String, enum: ['expired', 'revoked', 'offboarded'] },
          stalled: Boolean,
        },
        { _id: false },
      ),
      default: undefined,
    },
    externalUser: String,
    notifiedExpiringAt: Date,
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
// The worker looks up due provider-side work by this.
accessGrantSchema.index({ mechanism: 1, status: 1, 'sync.nextAttemptAt': 1 });
accessGrantSchema.index({ organizationId: 1, userId: 1, createdAt: -1 });

export const AccessGrantModel = model<AccessGrantRecord>('AccessGrant', accessGrantSchema);
