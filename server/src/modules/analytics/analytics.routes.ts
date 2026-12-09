/**
 * Analytics routes under /orgs/:orgId/analytics (admins and managers).
 */
import { Router } from 'express';
import { sendData } from '../../shared/http.js';
import { requirePermission } from '../../shared/middleware/tenant.js';
import { getActor } from '../../shared/requestContext.js';
import { getOverviewAnalytics } from './analytics.service.js';

export const analyticsRouter = Router({ mergeParams: true });
analyticsRouter.get('/overview', requirePermission('analytics:read'), async (req, res) => {
  sendData(res, await getOverviewAnalytics(getActor(req)));
});
