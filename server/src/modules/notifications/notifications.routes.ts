/**
 * Notification routes under /orgs/:orgId/notifications. Everyone sees only their own.
 */
import { Router } from 'express';
import { z } from 'zod';
import { sendData } from '../../shared/http.js';
import { objectIdSchema } from '../../shared/objectId.js';
import { paginationQuerySchema, type PaginationQuery } from '../../shared/pagination.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { getActor } from '../../shared/requestContext.js';
import { countUnread, listNotifications, markRead } from './notifications.service.js';

const readSchema = z.object({ ids: z.array(objectIdSchema).max(100).optional() });

export const notificationsRouter = Router({ mergeParams: true });

notificationsRouter.get(
  '/',
  validateRequest({ query: paginationQuerySchema }),
  async (req, res) => {
    const actor = getActor(req);
    const query = req.query as unknown as PaginationQuery;
    const { items, total, unread } = await listNotifications(
      actor.organizationId,
      actor.userId,
      query,
    );
    res.json({ data: items, meta: { page: query.page, pageSize: query.pageSize, total, unread } });
  },
);
notificationsRouter.get('/unread-count', async (req, res) => {
  const actor = getActor(req);
  sendData(res, { unread: await countUnread(actor.organizationId, actor.userId) });
});
notificationsRouter.post('/read', validateRequest({ body: readSchema }), async (req, res) => {
  const actor = getActor(req);
  await markRead(actor.organizationId, actor.userId, req.body.ids);
  res.status(204).end();
});
