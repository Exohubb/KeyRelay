/**
 * HTTP layer for invitations.
 */
import type { RequestHandler } from 'express';
import { sendData } from '../../shared/http.js';
import { getAuth, getClientInfo, getTenant } from '../../shared/requestContext.js';
import {
  acceptInvitation,
  createInvitation,
  listInvitations,
  previewInvitation,
  revokeInvitation,
} from './invitations.service.js';

export const create: RequestHandler = async (req, res) => {
  const invitation = await createInvitation(
    getTenant(req).organizationId,
    getAuth(req).userId,
    req.body,
    getClientInfo(req).ip,
  );
  sendData(res, invitation, 201);
};

export const list: RequestHandler = async (req, res) => {
  sendData(res, await listInvitations(getTenant(req).organizationId));
};

export const revoke: RequestHandler = async (req, res) => {
  await revokeInvitation(
    getTenant(req).organizationId,
    getAuth(req).userId,
    String(req.params.invitationId),
    getClientInfo(req).ip,
  );
  res.status(204).end();
};

export const preview: RequestHandler = async (req, res) => {
  sendData(res, await previewInvitation(String(req.params.token)));
};

export const accept: RequestHandler = async (req, res) => {
  const result = await acceptInvitation(
    String(req.params.token),
    { id: getAuth(req).userId },
    getClientInfo(req).ip,
  );
  sendData(res, result);
};
