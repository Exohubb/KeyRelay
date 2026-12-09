/**
 * Access request and its review conversation. `isOpen` is true while the request awaits a
 * decision; a partial unique index on it allows one open request per person and resource,
 * which stops duplicates from double clicks and concurrent submissions.
 */
import { Schema, model, type Types } from 'mongoose';

export const REQUEST_STATUSES = [
  'pending',
  'needs_info',
  'approved',
  'rejected',
  'cancelled',
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const OPEN_REQUEST_STATUSES: readonly RequestStatus[] = ['pending', 'needs_info'];

export interface RequestMessage {
  authorId: Types.ObjectId;
  kind: 'info_request' | 'reply';
  message: string;
  createdAt: Date;
}

export interface AccessRequestRecord {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  resourceId: Types.ObjectId;
  requesterId: Types.ObjectId;
  type: 'new' | 'renewal';
  renewsGrantId?: Types.ObjectId;
  permissionLevel: string;
  durationHours: number;
  reason: string;
  /** GitHub username captured when the request was made (direct access only). */
  externalUser?: string;
  status: RequestStatus;
  isOpen: boolean;
  thread: RequestMessage[];
  decision?: {
    decidedBy: Types.ObjectId;
    decidedAt: Date;
    note?: string;
    permissionLevel?: string;
    durationHours?: number;
    automatic: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

const accessRequestSchema = new Schema<AccessRequestRecord>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    resourceId: { type: Schema.Types.ObjectId, ref: 'Resource', required: true },
    requesterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['new', 'renewal'], required: true },
    renewsGrantId: { type: Schema.Types.ObjectId, ref: 'AccessGrant' },
    permissionLevel: { type: String, required: true },
    durationHours: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    externalUser: { type: String, trim: true, maxlength: 39 },
    status: { type: String, enum: REQUEST_STATUSES, default: 'pending', required: true },
    isOpen: { type: Boolean, default: true, required: true },
    thread: {
      type: [
        new Schema<RequestMessage>(
          {
            authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
            kind: { type: String, enum: ['info_request', 'reply'], required: true },
            message: { type: String, required: true, maxlength: 500 },
          },
          { timestamps: { createdAt: true, updatedAt: false }, _id: false },
        ),
      ],
      default: [],
    },
    decision: {
      decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      decidedAt: Date,
      note: { type: String, maxlength: 500 },
      permissionLevel: String,
      durationHours: Number,
      automatic: Boolean,
    },
  },
  { timestamps: true },
);
accessRequestSchema.index(
  { organizationId: 1, requesterId: 1, resourceId: 1 },
  { unique: true, partialFilterExpression: { isOpen: true } },
);
accessRequestSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
accessRequestSchema.index({ organizationId: 1, requesterId: 1, createdAt: -1 });

export const AccessRequestModel = model<AccessRequestRecord>('AccessRequest', accessRequestSchema);
