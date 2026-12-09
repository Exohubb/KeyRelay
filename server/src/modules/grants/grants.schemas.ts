/**
 * Validation schemas for grant listing and revocation.
 */
import { z } from 'zod';
import { paginationQuerySchema } from '../../shared/pagination.js';

export const GRANT_STATUS_FILTERS = ['current', 'active', 'ending', 'expired', 'revoked'] as const;

export const listGrantsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(GRANT_STATUS_FILTERS).optional(),
  search: z.string().trim().max(100).optional(),
});

export const revokeGrantSchema = z.object({ reason: z.string().trim().max(500).optional() });
