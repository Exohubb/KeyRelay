/**
 * The landing page's permission table is written by hand. This keeps it identical to the table
 * the server actually enforces.
 */
import { describe, expect, it } from 'vitest';
import {
  hasPermission,
  permissionsForRole,
  ROLES,
  type Permission,
} from '../../../../server/src/shared/permissions';
import { PERMISSION_ROWS, ROLE_ORDER } from './permissionMatrix';

describe('landing permission table', () => {
  it('lists the same roles as the server', () => {
    expect([...ROLE_ORDER].sort()).toEqual([...ROLES].sort());
  });

  it('lists every server permission exactly once', () => {
    const serverPermissions = new Set(ROLES.flatMap((role) => permissionsForRole(role)));
    const rowIds = PERMISSION_ROWS.map((row) => row.id);
    expect(new Set(rowIds).size).toBe(rowIds.length);
    expect([...rowIds].sort()).toEqual([...serverPermissions].sort());
  });

  it.each(PERMISSION_ROWS.map((row) => [row.id, row] as const))(
    'matches the server roles for %s',
    (id, row) => {
      const serverRoles = ROLES.filter((role) => hasPermission(role, id as Permission));
      expect([...row.roles].sort()).toEqual([...serverRoles].sort());
    },
  );
});
