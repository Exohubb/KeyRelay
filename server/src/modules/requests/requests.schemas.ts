/**
 * Validation schemas for access requests and reviewer actions.
 */
import { z } from 'zod';
import { objectIdSchema } from '../../shared/objectId.js';
import { paginationQuerySchema } from '../../shared/pagination.js';

const durationHours = z
  .number()
  .int()
  .min(1)
  .max(24 * 365);
const reason = z
  .string()
  .trim()
  .min(10, 'explain why you need access (at least 10 characters)')
  .max(500);
const note = z.string().trim().max(500);

export const createRequestSchema = z.object({
  resourceId: objectIdSchema,
  permissionLevel: z.string().trim().min(1).max(30),
  durationHours,
  reason,
  /** Needed for GitHub resources. Saved to the person's profile for next time. */
  githubUsername: z.string().trim().max(39).optional(),
});

export const createRenewalSchema = z.object({ durationHours, reason });

export const approveRequestSchema = z.object({
  permissionLevel: z.string().trim().min(1).max(30).optional(),
  durationHours: durationHours.optional(),
  /** Gateway resources only: lowers this person's daily request cap. */
  dailyRequestLimit: z.number().int().min(1).max(100_000).optional(),
  note: note.optional(),
});

export const rejectRequestSchema = z.object({
  note: note.min(3, 'explain why the request is rejected'),
});
export const requestInfoSchema = z.object({ message: z.string().trim().min(3).max(500) });
export const replySchema = requestInfoSchema;

export const REQUEST_STATUS_FILTERS = [
  'open',
  'pending',
  'needs_info',
  'approved',
  'rejected',
  'cancelled',
  'all',
] as const;
export const listRequestsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(REQUEST_STATUS_FILTERS).optional(),
});

export const requestParamsSchema = z.object({ orgId: objectIdSchema, requestId: objectIdSchema });
export const grantParamsSchema = z.object({ orgId: objectIdSchema, grantId: objectIdSchema });

export type CreateRequestInput = z.infer<typeof createRequestSchema>;
export type CreateRenewalInput = z.infer<typeof createRenewalSchema>;
export type ApproveRequestInput = z.infer<typeof approveRequestSchema>;
export type ListRequestsQuery = z.infer<typeof listRequestsQuerySchema>;
