/**
 * Validation schemas for organization routes.
 */
import { z } from 'zod';
import { objectIdSchema } from '../../shared/objectId.js';

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2, 'must be at least 2 characters').max(80),
});

export const orgParamsSchema = z.object({ orgId: objectIdSchema });
