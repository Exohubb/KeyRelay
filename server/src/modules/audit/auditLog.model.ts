/**
 * Append-only audit log. Entries can be created and read, never changed or deleted:
 * every update and delete path is blocked at the schema level.
 */
import { Schema, model, type Types } from 'mongoose';

export interface AuditLogRecord {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  /** Missing for events caused by the system itself (worker jobs). */
  actorUserId?: Types.ObjectId;
  system?: boolean;
  action: string;
  targetType: string;
  targetId?: Types.ObjectId;
  metadata: Record<string, unknown>;
  ip?: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<AuditLogRecord>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    system: { type: Boolean, default: false },
    action: { type: String, required: true },
    targetType: { type: String, required: true },
    targetId: Schema.Types.ObjectId,
    metadata: { type: Schema.Types.Mixed, default: {} },
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditLogSchema.index({ organizationId: 1, createdAt: -1 });
auditLogSchema.index({ organizationId: 1, action: 1, createdAt: -1 });

const immutableMessage = 'Audit log entries are append-only and cannot be modified or deleted.';
const blockedQueryOperations = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'findOneAndReplace',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
] as const;
for (const operation of blockedQueryOperations) {
  auditLogSchema.pre(operation, () => {
    throw new Error(immutableMessage);
  });
}
auditLogSchema.pre('save', function () {
  if (!this.isNew) throw new Error(immutableMessage);
});
auditLogSchema.pre('deleteOne', { document: true, query: false }, () => {
  throw new Error(immutableMessage);
});

export const AuditLogModel = model<AuditLogRecord>('AuditLog', auditLogSchema);
