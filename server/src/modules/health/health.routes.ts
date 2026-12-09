/**
 * Liveness and readiness endpoint used by Docker, CI and uptime checks.
 * Reports database connectivity honestly instead of always returning OK.
 */
import { Router } from 'express';
import mongoose from 'mongoose';
import { sendData } from '../../shared/http.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const databaseReady = mongoose.connection.readyState === mongoose.ConnectionStates.connected;
  const status = databaseReady ? 'ok' : 'degraded';
  sendData(res, { status, database: databaseReady }, databaseReady ? 200 : 503);
});
