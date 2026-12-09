/**
 * Department routes under /orgs/:orgId/departments.
 */
import { Router } from 'express';
import { requirePermission } from '../../shared/middleware/tenant.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { create, list, remove, update } from './departments.controller.js';
import {
  createDepartmentSchema,
  departmentParamsSchema,
  updateDepartmentSchema,
} from './departments.schemas.js';

export const departmentsRouter = Router({ mergeParams: true });

departmentsRouter.get('/', requirePermission('departments:read'), list);
departmentsRouter.post(
  '/',
  requirePermission('departments:manage'),
  validateRequest({ body: createDepartmentSchema }),
  create,
);
departmentsRouter.patch(
  '/:departmentId',
  requirePermission('departments:manage'),
  validateRequest({ params: departmentParamsSchema, body: updateDepartmentSchema }),
  update,
);
departmentsRouter.delete(
  '/:departmentId',
  requirePermission('departments:manage'),
  validateRequest({ params: departmentParamsSchema }),
  remove,
);
