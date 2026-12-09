/**
 * HTTP layer for access requests and reviewer decisions.
 */
import type { RequestHandler } from 'express';
import { sendData } from '../../shared/http.js';
import { getActor } from '../../shared/requestContext.js';
import { approveRequest, rejectRequest, requestMoreInfo } from './approvals.service.js';
import { presentRequests } from './requestPresenter.js';
import type { ListRequestsQuery } from './requests.schemas.js';
import {
  cancelRequest,
  countOpenReviewRequests,
  createRenewal,
  createRequest,
  getRequestDetail,
  listMyRequests,
  listReviewRequests,
  replyToRequest,
} from './requests.service.js';

const requestId = (req: Parameters<RequestHandler>[0]) => String(req.params.requestId);
const presentOne = async (request: Parameters<typeof presentRequests>[0][number]) =>
  (await presentRequests([request]))[0];

export const create: RequestHandler = async (req, res) => {
  sendData(res, await presentOne(await createRequest(getActor(req), req.body)), 201);
};

export const renew: RequestHandler = async (req, res) => {
  sendData(
    res,
    await presentOne(await createRenewal(getActor(req), String(req.params.grantId), req.body)),
    201,
  );
};

export const listMine: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListRequestsQuery;
  const { items, total } = await listMyRequests(getActor(req), query);
  sendData(res, items, 200, { page: query.page, pageSize: query.pageSize, total });
};

export const listForReview: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListRequestsQuery;
  const { items, total } = await listReviewRequests(getActor(req), query);
  sendData(res, items, 200, { page: query.page, pageSize: query.pageSize, total });
};

export const reviewCount: RequestHandler = async (req, res) => {
  sendData(res, { open: await countOpenReviewRequests(getActor(req)) });
};

export const show: RequestHandler = async (req, res) => {
  sendData(res, await getRequestDetail(getActor(req), requestId(req)));
};

export const cancel: RequestHandler = async (req, res) => {
  await cancelRequest(getActor(req), requestId(req));
  sendData(res, await getRequestDetail(getActor(req), requestId(req)));
};

export const reply: RequestHandler = async (req, res) => {
  await replyToRequest(getActor(req), requestId(req), req.body.message);
  sendData(res, await getRequestDetail(getActor(req), requestId(req)));
};

export const approve: RequestHandler = async (req, res) => {
  sendData(res, await approveRequest(getActor(req), requestId(req), req.body));
};

export const reject: RequestHandler = async (req, res) => {
  sendData(res, await rejectRequest(getActor(req), requestId(req), req.body.note));
};

export const askForInfo: RequestHandler = async (req, res) => {
  sendData(res, await requestMoreInfo(getActor(req), requestId(req), req.body.message));
};
