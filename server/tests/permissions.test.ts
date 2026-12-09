/**
 * Unit tests for the role-permission matrix.
 */
import { describe, expect, it } from 'vitest';
import { hasPermission, permissionsForRole } from '../src/shared/permissions.js';

describe('hasPermission', () => {
  it('gives admins management rights', () => {
    expect(hasPermission('admin', 'members:manage')).toBe(true);
    expect(hasPermission('admin', 'invitations:manage')).toBe(true);
  });

  it('limits managers to read-only member access', () => {
    expect(hasPermission('manager', 'members:read')).toBe(true);
    expect(hasPermission('manager', 'members:manage')).toBe(false);
  });

  it('gives employees only department visibility', () => {
    expect(hasPermission('employee', 'departments:read')).toBe(true);
    expect(hasPermission('employee', 'members:read')).toBe(false);
    expect(hasPermission('employee', 'departments:manage')).toBe(false);
  });

  it('lists the permissions of a role consistently with hasPermission', () => {
    expect(permissionsForRole('employee')).toEqual(['departments:read']);
    expect(permissionsForRole('manager')).toEqual(['members:read', 'departments:read']);
    expect(permissionsForRole('admin')).toHaveLength(5);
  });
});
