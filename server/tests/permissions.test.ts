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
    for (const role of ['admin', 'manager', 'employee'] as const) {
      const listed = permissionsForRole(role);
      expect(listed.every((permission) => hasPermission(role, permission))).toBe(true);
    }
    expect(permissionsForRole('employee')).toEqual([
      'departments:read',
      'resources:read',
      'requests:create',
    ]);
    expect(permissionsForRole('manager')).toContain('requests:review');
    expect(permissionsForRole('employee')).not.toContain('requests:review');
    expect(permissionsForRole('employee')).not.toContain('grants:manage');
  });

  it('keeps access out of the admin role: admins manage the platform and do not use access', () => {
    expect(hasPermission('admin', 'requests:create')).toBe(false);
    expect(permissionsForRole('admin')).not.toContain('requests:create');
    expect(hasPermission('manager', 'requests:create')).toBe(true);
    expect(hasPermission('employee', 'requests:create')).toBe(true);
  });
  it('keeps resource management and approvals separate', () => {
    expect(hasPermission('admin', 'resources:manage')).toBe(true);
    expect(hasPermission('manager', 'resources:manage')).toBe(false);
    expect(hasPermission('manager', 'requests:review')).toBe(true);
    expect(hasPermission('manager', 'grants:manage')).toBe(true);
  });
});
