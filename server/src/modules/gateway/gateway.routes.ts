/**
 * Gateway routes: /gateway/v1/* . Authenticated by virtual key, not by session cookie, so there
 * is no CORS and no CSRF here. Bodies up to 1 MB are accepted (prompts can be large).
 */
import express, { Router } from 'express';
import type { AppDeps } from '../../appDeps.js';
import { handleGatewayRequest } from './gateway.service.js';

export function createGatewayRouter(deps: AppDeps): Router {
  const router = Router();
  router.use(express.json({ limit: '1mb' }));
  router.all('/*splat', async (req, res) => handleGatewayRequest(req, res, deps));
  return router;
}
