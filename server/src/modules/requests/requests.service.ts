/**
 * Access request lifecycle from the requester's side (create, renew, reply, cancel) and
 * the read models used by requesters and reviewers.
 */
import { conflict, notFound, validationFailed } from '../../shared/errors.js';
import { toSkipLimit } from '../../shared/pagination.js';
import type { Actor } from '../../shared/requestContext.js';
import { recordAudit } from '../audit/audit.service.js';
import { AccessGrantModel } from '../grants/accessGrant.model.js';
import { findLiveGrant } from '../grants/grants.service.js';
import { ResourceModel, type ResourceRecord } from '../resources/resource.model.js';
import { canRequestResource, getVisibleResource } from '../resources/resources.service.js';
import { GITHUB_USERNAME } from '../../providers/githubAdapter.js';
import { UserModel } from '../users/user.model.js';
import { notify, reviewerIdsFor } from '../notifications/notifications.service.js';
import { hasCredential } from '../vault/credentialQueries.js';
import {
  AccessRequestModel,
  OPEN_REQUEST_STATUSES,
  type AccessRequestRecord,
  type RequestStatus,
} from './accessRequest.model.js';
import { approveRequestAutomatically } from './approvals.service.js';
import { presentRequests } from './requestPresenter.js';
import type {
  CreateRenewalInput,
  CreateRequestInput,
  ListRequestsQuery,
} from './requests.schemas.js';
import { getManagedUserIds } from './reviewScope.js';

const fieldProblem = (path: string, message: string) =>
  validationFailed([{ in: 'body', path, message }]);

/** The GitHub username for a direct request: the one typed in the form, else the saved profile one. */
async function resolveGithubUsername(actor: Actor, typed: string | undefined): Promise<string> {
  const saved = typed
    ? undefined
    : (await UserModel.findById(actor.userId).select('githubUsername').lean())?.githubUsername;
  const username = typed ?? saved;
  if (!username) {
    throw validationFailed([
      { in: 'body', path: 'githubUsername', message: 'enter your GitHub username' },
    ]);
  }
  if (!GITHUB_USERNAME.test(username)) {
    throw validationFailed([
      { in: 'body', path: 'githubUsername', message: 'is not a valid GitHub username' },
    ]);
  }
  if (typed) await UserModel.updateOne({ _id: actor.userId }, { githubUsername: typed });
  return username;
}

function assertWithinPolicy(
  resource: ResourceRecord,
  permissionLevel: string,
  durationHours: number,
) {
  if (!resource.permissionLevels.includes(permissionLevel)) {
    throw fieldProblem(
      'permissionLevel',
      `must be one of: ${resource.permissionLevels.join(', ')}`,
    );
  }
  if (durationHours > resource.policy.maxDurationHours) {
    throw fieldProblem(
      'durationHours',
      `cannot exceed ${resource.policy.maxDurationHours} hours for this resource`,
    );
  }
}

async function insertOpenRequest(data: Partial<AccessRequestRecord>) {
  try {
    return await AccessRequestModel.create(data);
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw conflict('You already have an open request for this resource.');
    }
    throw error;
  }
}

async function auditCreated(actor: Actor, request: AccessRequestRecord, resourceName: string) {
  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: request.type === 'renewal' ? 'request.renewal_created' : 'request.created',
    targetType: 'request',
    targetId: request._id,
    metadata: {
      resource: resourceName,
      permissionLevel: request.permissionLevel,
      durationHours: request.durationHours,
    },
    ip: actor.ip,
  });
}

/** Policies that do not require approval grant access immediately, recorded as an automatic decision. */
async function finishCreation(
  actor: Actor,
  request: AccessRequestRecord,
  resource: ResourceRecord,
) {
  await auditCreated(actor, request, resource.name);
  if (resource.policy.requiresApproval) {
    await notify({
      organizationId: actor.organizationId,
      userIds: await reviewerIdsFor(actor.organizationId, actor.userId),
      type: 'request_submitted',
      title: `New access request for ${resource.name}`,
      body: request.reason,
      link: 'approvals',
    });
    return request;
  }
  return approveRequestAutomatically(actor, request, resource);
}

export async function createRequest(actor: Actor, input: CreateRequestInput) {
  const resource = await getVisibleResource(actor, input.resourceId);
  if (resource.status !== 'active') throw notFound('Resource');
  if (!canRequestResource(actor, resource)) throw notFound('Resource');
  assertWithinPolicy(resource, input.permissionLevel, input.durationHours);
  if (!(await hasCredential(actor.organizationId, resource._id))) {
    throw conflict(
      'This resource is not set up yet, so access cannot be requested. Ask an admin to finish setting it up.',
    );
  }

  const externalUser =
    resource.mechanism === 'direct'
      ? await resolveGithubUsername(actor, input.githubUsername)
      : undefined;
  const liveGrant = await findLiveGrant(actor.organizationId, actor.userId, resource._id);
  if (liveGrant)
    throw conflict('You already have access to this resource. Request a renewal instead.');

  const request = await insertOpenRequest({
    organizationId: actor.organizationId,
    resourceId: resource._id,
    requesterId: actor.userId,
    type: 'new',
    permissionLevel: input.permissionLevel,
    durationHours: input.durationHours,
    reason: input.reason,
    ...(externalUser ? { externalUser } : {}),
  });
  return finishCreation(actor, request, resource);
}

export async function createRenewal(actor: Actor, grantId: string, input: CreateRenewalInput) {
  const grant = await AccessGrantModel.findOne({
    _id: grantId,
    organizationId: actor.organizationId,
    userId: actor.userId,
  }).lean();
  if (!grant) throw notFound('Access grant');
  if (grant.status !== 'active' || grant.expiresAt <= new Date()) {
    throw conflict('This access is no longer active. Submit a new request instead.');
  }

  const resource = await ResourceModel.findOne({
    _id: grant.resourceId,
    organizationId: actor.organizationId,
    status: 'active',
  }).lean();
  if (!resource) throw conflict('This resource is no longer available.');
  assertWithinPolicy(resource, grant.permissionLevel, input.durationHours);

  const request = await insertOpenRequest({
    organizationId: actor.organizationId,
    resourceId: resource._id,
    requesterId: actor.userId,
    type: 'renewal',
    renewsGrantId: grant._id,
    ...(grant.externalUser ? { externalUser: grant.externalUser } : {}),
    permissionLevel: grant.permissionLevel,
    durationHours: input.durationHours,
    reason: input.reason,
  });
  return finishCreation(actor, request, resource);
}

export async function cancelRequest(actor: Actor, requestId: string) {
  const request = await AccessRequestModel.findOneAndUpdate(
    {
      _id: requestId,
      organizationId: actor.organizationId,
      requesterId: actor.userId,
      status: { $in: OPEN_REQUEST_STATUSES },
    },
    { status: 'cancelled', isOpen: false },
    { returnDocument: 'after' },
  );
  if (!request) {
    const exists = await AccessRequestModel.exists({
      _id: requestId,
      organizationId: actor.organizationId,
      requesterId: actor.userId,
    });
    if (!exists) throw notFound('Request');
    throw conflict('This request has already been decided or cancelled.');
  }
  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: 'request.cancelled',
    targetType: 'request',
    targetId: request._id,
    ip: actor.ip,
  });
  return request;
}

/** The requester answers a reviewer's question, which puts the request back in the review queue. */
export async function replyToRequest(actor: Actor, requestId: string, message: string) {
  const request = await AccessRequestModel.findOneAndUpdate(
    {
      _id: requestId,
      organizationId: actor.organizationId,
      requesterId: actor.userId,
      status: 'needs_info',
    },
    {
      status: 'pending',
      $push: { thread: { authorId: actor.userId, kind: 'reply', message, createdAt: new Date() } },
    },
    { returnDocument: 'after' },
  );
  if (!request) throw conflict('This request is not waiting for more information.');
  await notify({
    organizationId: actor.organizationId,
    userIds: await reviewerIdsFor(actor.organizationId, actor.userId),
    type: 'request_replied',
    title: 'A requester answered your question',
    body: message,
    link: 'approvals',
  });
  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: 'request.replied',
    targetType: 'request',
    targetId: request._id,
    ip: actor.ip,
  });
  return request;
}

const STATUS_FILTERS: Record<string, RequestStatus[] | undefined> = {
  open: [...OPEN_REQUEST_STATUSES],
  pending: ['pending'],
  needs_info: ['needs_info'],
  approved: ['approved'],
  rejected: ['rejected'],
  cancelled: ['cancelled'],
  all: undefined,
};

export async function listMyRequests(actor: Actor, query: ListRequestsQuery) {
  const statuses = STATUS_FILTERS[query.status ?? 'all'];
  const filter = {
    organizationId: actor.organizationId,
    requesterId: actor.userId,
    ...(statuses ? { status: { $in: statuses } } : {}),
  };
  const { skip, limit } = toSkipLimit(query);
  const [requests, total] = await Promise.all([
    AccessRequestModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AccessRequestModel.countDocuments(filter),
  ]);
  return { items: await presentRequests(requests), total };
}

/** Requests a reviewer may act on: all for admins, only their team's for managers. */
export async function listReviewRequests(actor: Actor, query: ListRequestsQuery) {
  const statuses = STATUS_FILTERS[query.status ?? 'open'];
  const filter: Record<string, unknown> = {
    organizationId: actor.organizationId,
    ...(statuses ? { status: { $in: statuses } } : {}),
  };
  if (actor.role === 'admin') {
    filter.requesterId = { $ne: actor.userId };
  } else {
    filter.requesterId = { $in: await getManagedUserIds(actor.organizationId, actor.userId) };
  }
  const { skip, limit } = toSkipLimit(query);
  const [requests, total] = await Promise.all([
    AccessRequestModel.find(filter).sort({ createdAt: 1 }).skip(skip).limit(limit).lean(),
    AccessRequestModel.countDocuments(filter),
  ]);
  return { items: await presentRequests(requests), total };
}

/** Full request detail for the requester, or for a reviewer who is in scope. */
export async function getRequestDetail(actor: Actor, requestId: string) {
  const request = await AccessRequestModel.findOne({
    _id: requestId,
    organizationId: actor.organizationId,
  }).lean();
  if (!request) throw notFound('Request');

  const isRequester = request.requesterId.equals(actor.userId);
  if (!isRequester) {
    if (actor.role === 'employee') throw notFound('Request');
    if (actor.role === 'manager') {
      const team = await getManagedUserIds(actor.organizationId, actor.userId);
      if (!team.some((id) => id.equals(request.requesterId))) throw notFound('Request');
    }
  }
  return (await presentRequests([request]))[0];
}

export async function countOpenReviewRequests(actor: Actor): Promise<number> {
  const scope =
    actor.role === 'admin'
      ? { $ne: actor.userId }
      : { $in: await getManagedUserIds(actor.organizationId, actor.userId) };
  return AccessRequestModel.countDocuments({
    organizationId: actor.organizationId,
    status: { $in: OPEN_REQUEST_STATUSES },
    requesterId: scope,
  });
}
