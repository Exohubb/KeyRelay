/**
 * Grant routes under /orgs/:orgId/grants, including renewal requests for a person's own grants.
 */
import { Router } from 'express';
import { requirePermission } from '../../shared/middleware/tenant.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { grantKeysRouter } from '../gateway/keys.routes.js';
import { renew } from '../requests/requests.controller.js';
import { createRenewalSchema, grantParamsSchema } from '../requests/requests.schemas.js';
import { listAll, listMine, revoke } from './grants.controller.js';
import { listGrantsQuerySchema, revokeGrantSchema } from './grants.schemas.js';

export const grantsRouter = Router({ mergeParams: true });

grantsRouter.get('/mine', validateRequest({ query: listGrantsQuerySchema }), listMine);
grantsRouter.get(
  '/',
  requirePermission('grants:manage'),
  validateRequest({ query: listGrantsQuerySchema }),
  listAll,
);
grantsRouter.post(
  '/:grantId/revoke',
  requirePermission('grants:manage'),
  validateRequest({ params: grantParamsSchema, body: revokeGrantSchema }),
  revoke,
);
grantsRouter.post(
  '/:grantId/renewals',
  requirePermission('requests:create'),
  validateRequest({ params: grantParamsSchema, body: createRenewalSchema }),
  renew,
);
grantsRouter.use('/:grantId/keys', grantKeysRouter);
