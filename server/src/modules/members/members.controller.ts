/**
 * HTTP layer for member management.
 */
import type { RequestHandler } from 'express';
import { Types } from 'mongoose';
import { sendData } from '../../shared/http.js';
import { getAuth, getClientInfo, getTenant } from '../../shared/requestContext.js';
import type { ListMembersQuery } from './members.schemas.js';
import { offboardMember } from './offboarding.service.js';
import { listMembers, updateMember } from './members.service.js';
import { getActor } from '../../shared/requestContext.js';

export const list: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListMembersQuery;
  const { items, total } = await listMembers(getTenant(req).organizationId, query);
  sendData(res, items, 200, { page: query.page, pageSize: query.pageSize, total });
};

export const update: RequestHandler = async (req, res) => {
  const tenant = getTenant(req);
  const membership = await updateMember(
    tenant.organizationId,
    getAuth(req).userId,
    new Types.ObjectId(String(req.params.userId)),
    req.body,
    getClientInfo(req).ip,
  );
  sendData(res, {
    userId: membership.userId.toString(),
    role: membership.role,
    departmentId: membership.departmentId?.toString() ?? null,
  });
};

export const offboard: RequestHandler = async (req, res) => {
  const result = await offboardMember(getActor(req), new Types.ObjectId(String(req.params.userId)));
  sendData(res, result);
};
