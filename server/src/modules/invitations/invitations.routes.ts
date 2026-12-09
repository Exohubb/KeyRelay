/**
 * Invitation routes. Admin management lives under /orgs/:orgId/invitations;
 * previewing and accepting by token live under /invitations/:token.
 */
import { Router } from 'express';
import { requireAuth } from '../auth/requireAuth.js';
import { requirePermission } from '../../shared/middleware/tenant.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { accept, create, list, preview, revoke } from './invitations.controller.js';
import {
  createInvitationSchema,
  invitationParamsSchema,
  invitationTokenParamsSchema,
} from './invitations.schemas.js';

export const orgInvitationsRouter = Router({ mergeParams: true });
orgInvitationsRouter.use(requirePermission('invitations:manage'));
orgInvitationsRouter.get('/', list);
orgInvitationsRouter.post('/', validateRequest({ body: createInvitationSchema }), create);
orgInvitationsRouter.delete(
  '/:invitationId',
  validateRequest({ params: invitationParamsSchema }),
  revoke,
);

export const invitationTokenRouter = Router();
invitationTokenRouter.get(
  '/:token',
  validateRequest({ params: invitationTokenParamsSchema }),
  preview,
);
invitationTokenRouter.post(
  '/:token/accept',
  requireAuth,
  validateRequest({ params: invitationTokenParamsSchema }),
  accept,
);
