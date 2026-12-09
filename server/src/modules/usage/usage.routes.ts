/**
 * Usage reporting routes: your own usage, and per-person usage for admins and managers.
 */
import { Router } from 'express';
import { z } from 'zod';
import { sendData } from '../../shared/http.js';
import { requirePermission } from '../../shared/middleware/tenant.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { getActor } from '../../shared/requestContext.js';
import { getMyUsage, getTeamUsage } from './usage.service.js';

const daysQuery = z.object({ days: z.coerce.number().int().min(1).max(90).default(7) });

export const usageRouter = Router({ mergeParams: true });
usageRouter.get('/mine', validateRequest({ query: daysQuery }), async (req, res) => {
  sendData(res, await getMyUsage(getActor(req), (req.query as unknown as { days: number }).days));
});
usageRouter.get(
  '/team',
  requirePermission('grants:manage'),
  validateRequest({ query: daysQuery }),
  async (req, res) => {
    sendData(
      res,
      await getTeamUsage(getActor(req), (req.query as unknown as { days: number }).days),
    );
  },
);
