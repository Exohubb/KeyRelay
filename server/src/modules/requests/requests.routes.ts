/**
 * Access request routes under /orgs/:orgId/requests. Static paths are declared before /:requestId.
 */
import { Router } from 'express';
import { requirePermission } from '../../shared/middleware/tenant.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import {
  approve,
  askForInfo,
  cancel,
  create,
  listForReview,
  listMine,
  reject,
  reply,
  reviewCount,
  show,
} from './requests.controller.js';
import {
  approveRequestSchema,
  createRequestSchema,
  listRequestsQuerySchema,
  rejectRequestSchema,
  replySchema,
  requestInfoSchema,
  requestParamsSchema,
} from './requests.schemas.js';

export const requestsRouter = Router({ mergeParams: true });

requestsRouter.post(
  '/',
  requirePermission('requests:create'),
  validateRequest({ body: createRequestSchema }),
  create,
);
requestsRouter.get('/mine', validateRequest({ query: listRequestsQuerySchema }), listMine);
requestsRouter.get(
  '/review',
  requirePermission('requests:review'),
  validateRequest({ query: listRequestsQuerySchema }),
  listForReview,
);
requestsRouter.get('/review/count', requirePermission('requests:review'), reviewCount);

const byId = validateRequest({ params: requestParamsSchema });
requestsRouter.get('/:requestId', byId, show);
requestsRouter.post('/:requestId/cancel', byId, cancel);
requestsRouter.post(
  '/:requestId/reply',
  validateRequest({ params: requestParamsSchema, body: replySchema }),
  reply,
);
requestsRouter.post(
  '/:requestId/approve',
  requirePermission('requests:review'),
  validateRequest({ params: requestParamsSchema, body: approveRequestSchema }),
  approve,
);
requestsRouter.post(
  '/:requestId/reject',
  requirePermission('requests:review'),
  validateRequest({ params: requestParamsSchema, body: rejectRequestSchema }),
  reject,
);
requestsRouter.post(
  '/:requestId/request-info',
  requirePermission('requests:review'),
  validateRequest({ params: requestParamsSchema, body: requestInfoSchema }),
  askForInfo,
);
