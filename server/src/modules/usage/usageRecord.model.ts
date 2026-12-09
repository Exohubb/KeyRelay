/**
 * One row per gateway call, used for per-person usage reporting. Prompts and responses are never
 * stored, only metadata about the call.
 */
import { Schema, model, type Types } from 'mongoose';

export const USAGE_OUTCOMES = ['ok', 'upstream_error', 'rate_limited', 'denied'] as const;
export type UsageOutcome = (typeof USAGE_OUTCOMES)[number];

export interface UsageRecordDoc {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  resourceId: Types.ObjectId;
  virtualKeyId: Types.ObjectId;
  route: string;
  model?: string;
  statusCode: number;
  outcome: UsageOutcome;
  durationMs: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  createdAt: Date;
}

const usageRecordSchema = new Schema<UsageRecordDoc>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    resourceId: { type: Schema.Types.ObjectId, ref: 'Resource', required: true },
    virtualKeyId: { type: Schema.Types.ObjectId, ref: 'VirtualKey', required: true },
    route: { type: String, required: true },
    model: { type: String, maxlength: 100 },
    statusCode: { type: Number, required: true },
    outcome: { type: String, enum: USAGE_OUTCOMES, required: true },
    durationMs: { type: Number, required: true },
    promptTokens: Number,
    completionTokens: Number,
    totalTokens: Number,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
usageRecordSchema.index({ organizationId: 1, userId: 1, createdAt: -1 });
usageRecordSchema.index({ organizationId: 1, resourceId: 1, createdAt: -1 });

export const UsageRecordModel = model<UsageRecordDoc>('UsageRecord', usageRecordSchema);
