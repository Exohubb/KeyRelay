/**
 * Member routes under /orgs/:orgId/members.
 */
import { Router } from 'express';
import { requirePermission } from '../../shared/middleware/tenant.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { list, offboard, update } from './members.controller.js';
import {
  listMembersQuerySchema,
  memberParamsSchema,
  updateMemberSchema,
} from './members.schemas.js';

export const membersRouter = Router({ mergeParams: true });

membersRouter.get(
  '/',
  requirePermission('members:read'),
  validateRequest({ query: listMembersQuerySchema }),
  list,
);
membersRouter.patch(
  '/:userId',
  requirePermission('members:manage'),
  validateRequest({ params: memberParamsSchema, body: updateMemberSchema }),
  update,
);
membersRouter.post(
  '/:userId/offboard',
  requirePermission('members:manage'),
  validateRequest({ params: memberParamsSchema }),
  offboard,
);
