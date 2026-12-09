/**
 * Virtual key management routes: create a key for your own gateway grant, list your keys, revoke.
 */
import { Router } from 'express';
import { sendData } from '../../shared/http.js';
import { requirePermission } from '../../shared/middleware/tenant.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { getActor } from '../../shared/requestContext.js';
import { z } from 'zod';
import { objectIdSchema } from '../../shared/objectId.js';
import { createVirtualKey, listMyKeys, revokeVirtualKey } from './virtualKeys.service.js';

const grantParams = z.object({ orgId: objectIdSchema, grantId: objectIdSchema });
const keyParams = z.object({ orgId: objectIdSchema, keyId: objectIdSchema });

/** Mounted at /orgs/:orgId/keys */
export const keysRouter = Router({ mergeParams: true });
keysRouter.get('/mine', async (req, res) => sendData(res, await listMyKeys(getActor(req))));
keysRouter.post('/:keyId/revoke', validateRequest({ params: keyParams }), async (req, res) => {
  sendData(res, await revokeVirtualKey(getActor(req), String(req.params.keyId)));
});

/** Mounted at /orgs/:orgId/grants/:grantId/keys */
export const grantKeysRouter = Router({ mergeParams: true });
grantKeysRouter.post(
  '/',
  requirePermission('requests:create'),
  validateRequest({ params: grantParams }),
  async (req, res) => {
    const key = await createVirtualKey(getActor(req), String(req.params.grantId));
    res.setHeader('Cache-Control', 'no-store');
    sendData(res, key, 201);
  },
);
