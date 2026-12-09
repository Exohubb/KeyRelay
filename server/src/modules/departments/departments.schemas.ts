/**
 * Validation schemas for departments.
 */
import { z } from 'zod';
import { objectIdSchema } from '../../shared/objectId.js';

const departmentName = z.string().trim().min(2, 'must be at least 2 characters').max(60);

export const createDepartmentSchema = z.object({
  name: departmentName,
  managerIds: z.array(objectIdSchema).max(10).default([]),
});

export const updateDepartmentSchema = z
  .object({
    name: departmentName.optional(),
    managerIds: z.array(objectIdSchema).max(10).optional(),
  })
  .refine((value) => value.name !== undefined || value.managerIds !== undefined, {
    message: 'Provide a name or managers to change.',
  });

export const departmentParamsSchema = z.object({
  orgId: objectIdSchema,
  departmentId: objectIdSchema,
});

export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
