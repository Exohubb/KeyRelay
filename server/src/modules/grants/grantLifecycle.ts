/**
 * Pure rules about grant state and expiry. Expiry is evaluated from `expiresAt` every time access
 * is checked, so an expired grant is denied even if the background worker has not run yet.
 */
import type { AccessGrantRecord, GrantStatus } from './accessGrant.model.js';

type GrantTiming = Pick<AccessGrantRecord, 'status' | 'expiresAt'> &
  Partial<Pick<AccessGrantRecord, 'mechanism'>>;

/** Statuses that stop being valid when the expiry time passes. */
const EXPIRING_STATUSES: readonly GrantStatus[] = ['approved', 'provisioning', 'active'];

export function effectiveGrantStatus(grant: GrantTiming, now = new Date()): GrantStatus {
  if (!EXPIRING_STATUSES.includes(grant.status) || grant.expiresAt > now) return grant.status;
  // Provider-side access cannot be called expired until the provider confirms removal: until then
  // the person may still have it, so it is shown as being revoked.
  return grant.mechanism === 'direct' ? 'revocation_pending' : 'expired';
}

/** True only when the grant currently allows use of the resource. */
export const isGrantUsable = (grant: GrantTiming, now = new Date()): boolean =>
  grant.status === 'active' && grant.expiresAt > now;

export const addHours = (from: Date, hours: number): Date =>
  new Date(from.getTime() + hours * 3_600_000);
