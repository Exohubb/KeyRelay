/**
 * Organization routes. Everything under /orgs/:orgId requires an active membership
 * (tenant isolation) and then applies per-route permissions.
 */
import { Router } from 'express';
import { requireTenant } from '../../shared/middleware/tenant.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { requireAuth } from '../auth/requireAuth.js';
import { departmentsRouter } from '../departments/departments.routes.js';
import { grantsRouter } from '../grants/grants.routes.js';
import { orgInvitationsRouter } from '../invitations/invitations.routes.js';
import { membersRouter } from '../members/members.routes.js';
import { requestsRouter } from '../requests/requests.routes.js';
import { createResourcesRouter } from '../resources/resources.routes.js';
import { keysRouter } from '../gateway/keys.routes.js';
import { usageRouter } from '../usage/usage.routes.js';
import type { AppDeps } from '../../appDeps.js';
import { analyticsRouter } from '../analytics/analytics.routes.js';
import { auditRouter } from '../audit/audit.routes.js';
import { notificationsRouter } from '../notifications/notifications.routes.js';
import { create, show } from './organization.controller.js';
import { createOrganizationSchema } from './organization.schemas.js';

export function createOrganizationsRouter(deps: AppDeps): Router {
  const tenantRouter = Router({ mergeParams: true });
  tenantRouter.use(requireTenant);
  tenantRouter.get('/', show);
  tenantRouter.use('/members', membersRouter);
  tenantRouter.use('/invitations', orgInvitationsRouter);
  tenantRouter.use('/departments', departmentsRouter);
  tenantRouter.use('/resources', createResourcesRouter(deps));
  tenantRouter.use('/requests', requestsRouter);
  tenantRouter.use('/grants', grantsRouter);
  tenantRouter.use('/keys', keysRouter);
  tenantRouter.use('/usage', usageRouter);
  tenantRouter.use('/notifications', notificationsRouter);
  tenantRouter.use('/audit', auditRouter);
  tenantRouter.use('/analytics', analyticsRouter);

  const organizationsRouter = Router();
  organizationsRouter.use(requireAuth);
  organizationsRouter.post('/', validateRequest({ body: createOrganizationSchema }), create);
  organizationsRouter.use('/:orgId', tenantRouter);
  return organizationsRouter;
}
