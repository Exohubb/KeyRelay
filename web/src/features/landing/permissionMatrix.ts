/**
 * What each role can do, in plain words, keyed by the real permission names the server uses.
 * `permissionMatrix.test.ts` compares this table with `server/src/shared/permissions.ts`, so the
 * page cannot quietly drift away from what the product enforces.
 */
export type RoleId = 'admin' | 'manager' | 'employee';

export interface PermissionRow {
  /** The server's permission name. */
  id: string;
  label: string;
  roles: readonly RoleId[];
}

export const PERMISSION_ROWS: readonly PermissionRow[] = [
  {
    id: 'resources:read',
    label: 'Browse the resource catalog',
    roles: ['admin', 'manager', 'employee'],
  },
  {
    id: 'requests:create',
    label: 'Request, renew and use access',
    roles: ['manager', 'employee'],
  },
  { id: 'departments:read', label: 'See departments', roles: ['admin', 'manager', 'employee'] },
  { id: 'requests:review', label: 'Approve, ask or reject requests', roles: ['admin', 'manager'] },
  { id: 'grants:manage', label: 'See and revoke active access', roles: ['admin', 'manager'] },
  { id: 'analytics:read', label: 'See workspace analytics', roles: ['admin', 'manager'] },
  { id: 'members:read', label: 'See the people in the workspace', roles: ['admin', 'manager'] },
  { id: 'members:manage', label: 'Change roles and offboard people', roles: ['admin'] },
  { id: 'invitations:manage', label: 'Invite people', roles: ['admin'] },
  { id: 'departments:manage', label: 'Create departments and assign managers', roles: ['admin'] },
  {
    id: 'resources:manage',
    label: 'Add resources, set policy, store credentials',
    roles: ['admin'],
  },
  { id: 'audit:read', label: 'Search the audit log', roles: ['admin'] },
];

export const ROLE_DETAILS: Record<
  RoleId,
  { name: string; line: string; can: readonly string[]; limits: readonly string[] }
> = {
  admin: {
    name: 'Admin',
    line: 'Runs the platform. Never uses the access it hands out.',
    can: [
      'Invite people and offboard them in one step',
      'Create departments and choose their managers',
      'Add resources, set the policy, store the credentials',
      "Review anyone's request and revoke any access",
      'See usage per person and search the audit log',
    ],
    limits: [
      'Cannot request, renew or use access, and holds no keys',
      'Can store a credential but never view it again',
      'Cannot offboard themselves or the last admin',
    ],
  },
  manager: {
    name: 'Manager',
    line: 'Decides for their team.',
    can: [
      'See requests from the departments they manage',
      'Approve with a lower level, a shorter time or a smaller daily limit',
      'Ask a question, or reject with a reason',
      "Revoke their team's access and see their team's usage",
    ],
    limits: [
      'Sees only their own departments',
      'Cannot change resources, people or credentials',
      'Cannot approve their own request',
    ],
  },
  employee: {
    name: 'Employee',
    line: 'Asks, then gets on with work.',
    can: [
      'Browse the resources their department may use',
      'Request access with a reason and a duration',
      "Answer a reviewer's question",
      'Use approved access, renew it, and see their own usage',
    ],
    limits: ["Cannot see anyone else's requests", 'Cannot review, revoke or change anything'],
  },
};

export const ROLE_ORDER: readonly RoleId[] = ['admin', 'manager', 'employee'];

export const RULES = [
  {
    title: 'Checked on the server, every time',
    text: 'Hiding a button is a convenience. Each request is authorized again by the API.',
  },
  {
    title: 'Managers act on their own people',
    text: 'A manager sees and decides only for the departments they manage. Anything else looks like it does not exist.',
  },
  {
    title: 'Admins manage, they do not use',
    text: 'Admins set up resources and decide who gets access, but cannot request it, hold a key or view a stored secret. Nobody reviews their own request either.',
  },
  {
    title: 'Outsiders get "not found"',
    text: "Another workspace's data answers 404, not 403, so ids cannot be probed.",
  },
] as const;
