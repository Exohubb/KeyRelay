/**
 * Validation schemas for credential routes.
 */
import { z } from 'zod';
import { objectIdSchema } from '../../shared/objectId.js';

export const saveCredentialSchema = z.object({
  secret: z.string().trim().min(8, 'must be at least 8 characters').max(4096),
});

export const credentialParamsSchema = z.object({
  orgId: objectIdSchema,
  resourceId: objectIdSchema,
});
