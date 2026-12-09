/**
 * Validation schemas for the resource catalog.
 */
import { z } from 'zod';
import { objectIdSchema } from '../../shared/objectId.js';
import { paginationQuerySchema } from '../../shared/pagination.js';
import { GATEWAY_PROVIDER_IDS } from '../../providers/gatewayProviders.js';
import { ACCESS_MECHANISMS, RESOURCE_CATEGORIES, RESOURCE_STATUSES } from './resource.constants.js';

const MAX_DURATION_HOURS = 24 * 365;

const permissionLevels = z
  .array(z.string().trim().min(1).max(30))
  .min(1, 'add at least one permission level')
  .max(6)
  .refine((levels) => new Set(levels.map((level) => level.toLowerCase())).size === levels.length, {
    message: 'permission levels must be unique',
  });

const gatewaySettings = {
  allowedModels: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  requestsPerMinute: z.number().int().min(1).max(600).default(20),
  dailyRequestLimit: z.number().int().min(1).max(100_000).default(1000),
};

const baseResourceShape = {
  name: z.string().trim().min(2, 'must be at least 2 characters').max(80),
  description: z.string().trim().max(500).default(''),
  category: z.enum(RESOURCE_CATEGORIES),
  provider: z.string().trim().max(40).optional(),
  permissionLevels,
  maxDurationHours: z.number().int().min(1).max(MAX_DURATION_HOURS),
  requiresApproval: z.boolean().default(true),
  allowedDepartmentIds: z.array(objectIdSchema).max(50).default([]),
};

export const createResourceSchema = z.object({
  ...baseResourceShape,
  mechanism: z.enum(ACCESS_MECHANISMS),
  /** Required for gateway resources, rejected for others. Checked in the service. */
  gateway: z.object({ provider: z.enum(GATEWAY_PROVIDER_IDS), ...gatewaySettings }).optional(),
  /** Required for direct resources, rejected for others. */
  direct: z
    .object({
      provider: z.literal('github'),
      owner: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_.-]{1,100}$/, 'letters, digits, dots, dashes and underscores only'),
      repo: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9_.-]{1,100}$/, 'letters, digits, dots, dashes and underscores only'),
    })
    .optional(),
});

/** The delivery mechanism is fixed at creation because existing grants depend on it. */
export const updateResourceSchema = z
  .object({
    ...baseResourceShape,
    status: z.enum(RESOURCE_STATUSES),
    /** The provider cannot be changed because the stored credential belongs to it. */
    gateway: z.object(gatewaySettings).partial(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to change.',
  });

export const listResourcesQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  category: z.enum(RESOURCE_CATEGORIES).optional(),
  status: z.enum(RESOURCE_STATUSES).optional(),
});

export const resourceParamsSchema = z.object({ orgId: objectIdSchema, resourceId: objectIdSchema });

export type CreateResourceInput = z.infer<typeof createResourceSchema>;
export type UpdateResourceInput = z.infer<typeof updateResourceSchema>;
export type ListResourcesQuery = z.infer<typeof listResourcesQuerySchema>;
