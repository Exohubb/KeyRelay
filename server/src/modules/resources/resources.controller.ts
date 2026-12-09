/**
 * HTTP layer for the resource catalog.
 */
import type { RequestHandler } from 'express';
import { sendData } from '../../shared/http.js';
import { getActor } from '../../shared/requestContext.js';
import type { ListResourcesQuery } from './resources.schemas.js';
import {
  createResource,
  getVisibleResource,
  listResources,
  updateResource,
} from './resources.service.js';

export const list: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListResourcesQuery;
  const { items, total } = await listResources(getActor(req), query);
  sendData(res, items, 200, { page: query.page, pageSize: query.pageSize, total });
};

export const show: RequestHandler = async (req, res) => {
  const resource = await getVisibleResource(getActor(req), String(req.params.resourceId));
  sendData(res, resource);
};

export const create: RequestHandler = async (req, res) => {
  sendData(res, await createResource(getActor(req), req.body), 201);
};

export const update: RequestHandler = async (req, res) => {
  sendData(res, await updateResource(getActor(req), String(req.params.resourceId), req.body));
};
