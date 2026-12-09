/**
 * Credential routes under /orgs/:orgId/resources/:resourceId/credential.
 * Managing a credential is an admin action. Revealing is open to admins and to people with active
 * access to a vault resource (checked in the service). Responses are never cached.
 */
import { Router, type RequestHandler } from 'express';
import type { AppDeps } from '../../appDeps.js';
import { sendData } from '../../shared/http.js';
import { requirePermission } from '../../shared/middleware/tenant.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { getActor } from '../../shared/requestContext.js';
import { saveCredentialSchema, credentialParamsSchema } from './vault.schemas.js';
import {
  listCredentialVersions,
  revealCredential,
  saveCredential,
  verifyCredential,
} from './vault.service.js';

export function createCredentialRouter(deps: AppDeps): Router {
  const router = Router({ mergeParams: true });
  const resourceId = (req: Parameters<RequestHandler>[0]) => String(req.params.resourceId);
  const params = validateRequest({ params: credentialParamsSchema });

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/', requirePermission('resources:manage'), params, async (req, res) => {
    sendData(res, await listCredentialVersions(getActor(req), resourceId(req)));
  });
  router.put(
    '/',
    requirePermission('resources:manage'),
    validateRequest({ params: credentialParamsSchema, body: saveCredentialSchema }),
    async (req, res) => {
      sendData(res, await saveCredential(getActor(req), resourceId(req), req.body.secret), 201);
    },
  );
  router.post('/verify', requirePermission('resources:manage'), params, async (req, res) => {
    sendData(res, await verifyCredential(getActor(req), resourceId(req), deps));
  });
  router.post('/reveal', requirePermission('resources:read'), params, async (req, res) => {
    sendData(res, await revealCredential(getActor(req), resourceId(req), deps));
  });
  return router;
}
