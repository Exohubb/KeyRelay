/**
 * HTTP layer for departments.
 */
import type { RequestHandler } from 'express';
import { sendData } from '../../shared/http.js';
import { getAuth, getClientInfo, getTenant } from '../../shared/requestContext.js';
import {
  createDepartment,
  deleteDepartment,
  listDepartments,
  updateDepartment,
} from './departments.service.js';

export const list: RequestHandler = async (req, res) => {
  sendData(res, await listDepartments(getTenant(req).organizationId));
};

export const create: RequestHandler = async (req, res) => {
  const department = await createDepartment(
    getTenant(req).organizationId,
    getAuth(req).userId,
    req.body,
    getClientInfo(req).ip,
  );
  sendData(res, department, 201);
};

export const update: RequestHandler = async (req, res) => {
  const department = await updateDepartment(
    getTenant(req).organizationId,
    getAuth(req).userId,
    String(req.params.departmentId),
    req.body,
    getClientInfo(req).ip,
  );
  sendData(res, department);
};

export const remove: RequestHandler = async (req, res) => {
  await deleteDepartment(
    getTenant(req).organizationId,
    getAuth(req).userId,
    String(req.params.departmentId),
    getClientInfo(req).ip,
  );
  res.status(204).end();
};
