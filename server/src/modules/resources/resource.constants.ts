/**
 * Fixed vocabularies for the resource catalog.
 */
export const RESOURCE_CATEGORIES = [
  'ai',
  'developer_tools',
  'cloud',
  'database',
  'collaboration',
  'application',
  'other',
] as const;
export type ResourceCategory = (typeof RESOURCE_CATEGORIES)[number];

/** How access to a resource is delivered. */
export const ACCESS_MECHANISMS = ['vault', 'gateway', 'direct'] as const;
export type AccessMechanism = (typeof ACCESS_MECHANISMS)[number];

/** Mechanisms that can be used today. `direct` covers providers with a permission API (GitHub). */
export const AVAILABLE_MECHANISMS: readonly AccessMechanism[] = ['vault', 'gateway', 'direct'];

export const RESOURCE_STATUSES = ['active', 'archived'] as const;
export type ResourceStatus = (typeof RESOURCE_STATUSES)[number];
