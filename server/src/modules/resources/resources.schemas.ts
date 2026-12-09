/**
 * Validation schemas for the resource catalog.
 */
import { z } from 'zod';
import { objectIdSchema } from '../../shared/objectId.js';
import { paginationQuerySchema } from '../../shared/pagination.js';
import { ACCESS_MECHANISMS, RESOURCE_CATEGORIES, RESOURCE_STATUSES } from './resource.constants.js';

const MAX_DURATION_HOURS = 24 * 365;

const permissionLevels = z
  .array(z.string().trim().min(1).max(30))
  .min(1, 'add at least one permission level')
  .max(6)
  .refine((levels) => new Set(levels.map((level) => level.toLowerCase())).size === levels.length, {
    message: 'permission levels must be unique',
  });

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
});

/** The delivery mechanism is fixed at creation because existing grants depend on it. */
export const updateResourceSchema = z
  .object({
    ...baseResourceShape,
    status: z.enum(RESOURCE_STATUSES),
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
