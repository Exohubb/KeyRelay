/**
 * HTTP layer for organizations.
 */
import type { RequestHandler } from 'express';
import { sendData } from '../../shared/http.js';
import { permissionsForRole } from '../../shared/permissions.js';
import { getAuth, getClientInfo, getTenant } from '../../shared/requestContext.js';
import {
  createOrganization,
  getOrganization,
  toPublicOrganization,
} from './organization.service.js';

export const create: RequestHandler = async (req, res) => {
  const { userId } = getAuth(req);
  const organization = await createOrganization(userId, req.body.name, getClientInfo(req).ip);
  sendData(res, { ...toPublicOrganization(organization), role: 'admin' }, 201);
};

export const show: RequestHandler = async (req, res) => {
  const tenant = getTenant(req);
  const organization = await getOrganization(tenant.organizationId);
  sendData(res, {
    ...toPublicOrganization(organization),
    role: tenant.role,
    permissions: permissionsForRole(tenant.role),
  });
};
