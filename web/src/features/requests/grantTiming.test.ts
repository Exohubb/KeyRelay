/**
 * The date line under each access: access that has not started yet must not read as "ended".
 */
import { describe, expect, it } from 'vitest';
import type { Grant } from '@/features/grants/grantsApi';
import { grantTiming } from './MyAccessPage';

const inOneWeek = new Date(Date.now() + 7 * 86_400_000).toISOString();
const grant = (status: string, extra: Partial<Grant> = {}) =>
  ({ status, expiresAt: inOneWeek, revokedAt: null, ...extra }) as Grant;

describe('grantTiming', () => {
  it('says "ended" only for access that really ended', () => {
    expect(grantTiming(grant('expired'))).toMatch(/^ended /);
    for (const status of ['approved', 'provisioning', 'revocation_pending', 'failed', 'active']) {
      expect(grantTiming(grant(status)), status).not.toMatch(/ended/);
    }
  });

  it('describes access that is waiting for GitHub as running until its end date', () => {
    expect(grantTiming(grant('provisioning'))).toMatch(/^until /);
  });

  it('shows the revocation date, and that a GitHub removal is under way', () => {
    expect(grantTiming(grant('revoked', { revokedAt: inOneWeek }))).toMatch(/^revoked /);
    expect(grantTiming(grant('revocation_pending'))).toBe('being removed');
  });
});
