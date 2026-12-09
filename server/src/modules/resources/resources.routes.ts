/**
 * Resource catalog routes under /orgs/:orgId/resources.
 */
import { Router } from 'express';
import type { AppDeps } from '../../appDeps.js';
import { createCredentialRouter } from '../vault/vault.routes.js';
import { requirePermission } from '../../shared/middleware/tenant.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { create, list, update } from './resources.controller.js';
import {
  createResourceSchema,
  listResourcesQuerySchema,
  resourceParamsSchema,
  updateResourceSchema,
} from './resources.schemas.js';

export function createResourcesRouter(deps: AppDeps): Router {
  const resourcesRouter = Router({ mergeParams: true });

  resourcesRouter.get(
    '/',
    requirePermission('resources:read'),
    validateRequest({ query: listResourcesQuerySchema }),
    list,
  );
  resourcesRouter.post(
    '/',
    requirePermission('resources:manage'),
    validateRequest({ body: createResourceSchema }),
    create,
  );
  resourcesRouter.patch(
    '/:resourceId',
    requirePermission('resources:manage'),
    validateRequest({ params: resourceParamsSchema, body: updateResourceSchema }),
    update,
  );
  resourcesRouter.use('/:resourceId/credential', createCredentialRouter(deps));
  return resourcesRouter;
}
