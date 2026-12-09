/**
 * Pure rules about grant state and expiry. Expiry is evaluated from `expiresAt` every time access
 * is checked, so an expired grant is denied even if the background worker has not run yet.
 */
import type { AccessGrantRecord, GrantStatus } from './accessGrant.model.js';

type GrantTiming = Pick<AccessGrantRecord, 'status' | 'expiresAt'>;

/** Statuses that stop being valid when the expiry time passes. */
const EXPIRING_STATUSES: readonly GrantStatus[] = ['approved', 'provisioning', 'active'];

export function effectiveGrantStatus(grant: GrantTiming, now = new Date()): GrantStatus {
  return EXPIRING_STATUSES.includes(grant.status) && grant.expiresAt <= now
    ? 'expired'
    : grant.status;
}

/** True only when the grant currently allows use of the resource. */
export const isGrantUsable = (grant: GrantTiming, now = new Date()): boolean =>
  grant.status === 'active' && grant.expiresAt > now;

export const addHours = (from: Date, hours: number): Date =>
  new Date(from.getTime() + hours * 3_600_000);
