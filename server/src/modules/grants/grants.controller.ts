/**
 * HTTP layer for access grants.
 */
import type { RequestHandler } from 'express';
import { sendData } from '../../shared/http.js';
import { getActor } from '../../shared/requestContext.js';
import type { GrantListQuery } from './grants.service.js';
import { listGrants, listMyGrants, presentGrants, revokeGrant } from './grants.service.js';

export const listAll: RequestHandler = async (req, res) => {
  const query = req.query as unknown as GrantListQuery;
  const { items, total } = await listGrants(getActor(req), query);
  sendData(res, items, 200, { page: query.page, pageSize: query.pageSize, total });
};

export const listMine: RequestHandler = async (req, res) => {
  const query = req.query as unknown as GrantListQuery;
  sendData(res, await listMyGrants(getActor(req), query.status));
};

export const revoke: RequestHandler = async (req, res) => {
  const grant = await revokeGrant(getActor(req), String(req.params.grantId), req.body.reason);
  sendData(res, (await presentGrants([grant]))[0]);
};
