/**
 * Validation schemas for member management.
 */
import { z } from 'zod';
import { objectIdSchema } from '../../shared/objectId.js';
import { paginationQuerySchema } from '../../shared/pagination.js';
import { ROLES } from '../../shared/permissions.js';

export const listMembersQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  role: z.enum(ROLES).optional(),
});

export const memberParamsSchema = z.object({ orgId: objectIdSchema, userId: objectIdSchema });

export const updateMemberSchema = z
  .object({
    role: z.enum(ROLES).optional(),
    departmentId: objectIdSchema.nullable().optional(),
  })
  .refine((value) => value.role !== undefined || value.departmentId !== undefined, {
    message: 'Provide a role or a department to change.',
  });

export type ListMembersQuery = z.infer<typeof listMembersQuerySchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
