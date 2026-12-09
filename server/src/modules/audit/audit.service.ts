/**
 * Writes audit events. This is the only code path that creates audit log entries.
 * Metadata is redacted so secrets can never be persisted by accident.
 */
import type { Types } from 'mongoose';
import { AuditLogModel } from './auditLog.model.js';

const SENSITIVE_KEY = /password|secret|token|api[-_]?key|authorization|credential/i;

export function redactSensitive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSensitive);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        SENSITIVE_KEY.test(key) ? '[redacted]' : redactSensitive(inner),
      ]),
    );
  }
  return value;
}

export interface AuditEvent {
  organizationId: Types.ObjectId;
  /** Leave out for events caused by the system itself (worker jobs). */
  actorUserId?: Types.ObjectId;
  action: string;
  targetType: string;
  targetId?: Types.ObjectId;
  metadata?: Record<string, unknown>;
  ip?: string;
}

export async function recordAudit(event: AuditEvent): Promise<void> {
  await AuditLogModel.create({
    ...event,
    system: event.actorUserId === undefined,
    metadata: redactSensitive(event.metadata ?? {}) as Record<string, unknown>,
  });
}
