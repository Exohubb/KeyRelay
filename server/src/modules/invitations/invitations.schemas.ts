/**
 * Validation schemas for invitations.
 */
import { z } from 'zod';
import { objectIdSchema } from '../../shared/objectId.js';
import { ROLES } from '../../shared/permissions.js';

export const createInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('must be a valid email address')),
  role: z.enum(ROLES),
  departmentId: objectIdSchema.nullable().optional(),
});

export const invitationParamsSchema = z.object({
  orgId: objectIdSchema,
  invitationId: objectIdSchema,
});
export const invitationTokenParamsSchema = z.object({ token: z.string().min(20).max(100) });

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
