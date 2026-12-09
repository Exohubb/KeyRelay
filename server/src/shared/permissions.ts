/**
 * Single source of truth for what each organization role may do.
 * Routes ask for a named permission instead of checking role names, so access rules
 * can be reviewed and tested in one place.
 */
export const ROLES = ['admin', 'manager', 'employee'] as const;
export type Role = (typeof ROLES)[number];

const PERMISSIONS = {
  'members:read': ['admin', 'manager'],
  'members:manage': ['admin'],
  'invitations:manage': ['admin'],
  'departments:read': ['admin', 'manager', 'employee'],
  'departments:manage': ['admin'],
  'resources:read': ['admin', 'manager', 'employee'],
  'resources:manage': ['admin'],
  'requests:create': ['admin', 'manager', 'employee'],
  'requests:review': ['admin', 'manager'],
  'grants:manage': ['admin', 'manager'],
  'audit:read': ['admin'],
  'analytics:read': ['admin', 'manager'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

/** Permissions granted to a role, sent to the web app so it never duplicates the matrix. */
export function permissionsForRole(role: Role): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((permission) =>
    hasPermission(role, permission),
  );
}
