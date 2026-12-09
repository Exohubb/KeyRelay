/**
 * Virtual API key issued to one person for one grant. Only a SHA-256 hash is stored; the full key
 * is shown once at creation. A partial unique index allows one active key per grant.
 */
import { Schema, model, type Types } from 'mongoose';

export interface VirtualKeyRecord {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  resourceId: Types.ObjectId;
  grantId: Types.ObjectId;
  keyHash: string;
  /** Non-secret display hint, e.g. "kr_live_Ab3x...9fQz". */
  hint: string;
  status: 'active' | 'revoked';
  lastUsedAt?: Date;
  revokedAt?: Date;
  revokedBy?: Types.ObjectId;
  createdAt: Date;
}

const virtualKeySchema = new Schema<VirtualKeyRecord>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    resourceId: { type: Schema.Types.ObjectId, ref: 'Resource', required: true },
    grantId: { type: Schema.Types.ObjectId, ref: 'AccessGrant', required: true },
    keyHash: { type: String, required: true, unique: true },
    hint: { type: String, required: true },
    status: { type: String, enum: ['active', 'revoked'], default: 'active', required: true },
    lastUsedAt: Date,
    revokedAt: Date,
    revokedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
virtualKeySchema.index(
  { grantId: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } },
);
virtualKeySchema.index({ organizationId: 1, userId: 1, createdAt: -1 });

export const VirtualKeyModel = model<VirtualKeyRecord>('VirtualKey', virtualKeySchema);
