/**
 * Reviewer decisions: approve (optionally with changes), reject, or ask for more information.
 *
 * Every decision first claims the request with a conditional update, so two reviewers acting at
 * the same moment cannot both decide it. If creating the grant fails after a claim, the claim is
 * undone so the request returns to the queue instead of being approved without access.
 */
import type { Types } from 'mongoose';
import { conflict, forbidden, notFound, validationFailed } from '../../shared/errors.js';
import type { Actor } from '../../shared/requestContext.js';
import { recordAudit } from '../audit/audit.service.js';
import { createGrant, extendGrant, usageLimitsFor } from '../grants/grants.service.js';
import { notify } from '../notifications/notifications.service.js';
import { ResourceModel, type ResourceRecord } from '../resources/resource.model.js';
import {
  AccessRequestModel,
  OPEN_REQUEST_STATUSES,
  type AccessRequestRecord,
} from './accessRequest.model.js';
import type { ApproveRequestInput } from './requests.schemas.js';
import { presentRequests } from './requestPresenter.js';
import { getManagedUserIds } from './reviewScope.js';

/** Loads a request the actor is allowed to review. Out-of-scope requests look like they do not exist. */
async function loadReviewableRequest(
  actor: Actor,
  requestId: string,
): Promise<AccessRequestRecord> {
  const request = await AccessRequestModel.findOne({
    _id: requestId,
    organizationId: actor.organizationId,
  }).lean();
  if (!request) throw notFound('Request');
  if (request.requesterId.equals(actor.userId))
    throw forbidden('You cannot review your own request.');

  if (actor.role === 'manager') {
    const team = await getManagedUserIds(actor.organizationId, actor.userId);
    if (!team.some((id) => id.equals(request.requesterId))) throw notFound('Request');
  } else if (actor.role !== 'admin') {
    throw forbidden();
  }
  return request;
}

async function loadResourceForDecision(request: AccessRequestRecord): Promise<ResourceRecord> {
  const resource = await ResourceModel.findOne({
    _id: request.resourceId,
    organizationId: request.organizationId,
  }).lean();
  if (!resource || resource.status !== 'active')
    throw conflict('This resource is archived, so access cannot be granted.');
  return resource;
}

interface Decision {
  decidedBy: Types.ObjectId;
  permissionLevel: string;
  durationHours: number;
  note?: string | undefined;
  dailyRequestLimit?: number | undefined;
  automatic: boolean;
}

/** Claims the open request, creates or extends the grant, and undoes the claim if that fails. */
async function approveWithClaim(
  actor: Actor,
  request: AccessRequestRecord,
  resource: ResourceRecord,
  decision: Decision,
) {
  const previous = await AccessRequestModel.findOneAndUpdate(
    {
      _id: request._id,
      organizationId: actor.organizationId,
      status: { $in: OPEN_REQUEST_STATUSES },
    },
    {
      status: 'approved',
      isOpen: false,
      decision: {
        decidedBy: decision.decidedBy,
        decidedAt: new Date(),
        note: decision.note,
        permissionLevel: decision.permissionLevel,
        durationHours: decision.durationHours,
        automatic: decision.automatic,
      },
    },
    { returnDocument: 'before' },
  );
  if (!previous) throw conflict('This request has already been decided.');

  try {
    const grant =
      request.type === 'renewal' && request.renewsGrantId
        ? await extendGrant(
            actor.organizationId,
            request.renewsGrantId,
            decision.durationHours,
            decision.permissionLevel,
            decision.dailyRequestLimit === undefined
              ? undefined
              : usageLimitsFor(resource, decision.dailyRequestLimit),
          )
        : await createGrant({
            request,
            resource,
            permissionLevel: decision.permissionLevel,
            durationHours: decision.durationHours,
            dailyRequestLimit: decision.dailyRequestLimit,
            externalUser: request.externalUser,
            grantedBy: decision.decidedBy,
          });

    await recordAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.userId,
      action: decision.automatic ? 'request.auto_approved' : 'request.approved',
      targetType: 'request',
      targetId: request._id,
      metadata: {
        resource: resource.name,
        requester: request.requesterId.toString(),
        permissionLevel: decision.permissionLevel,
        durationHours: decision.durationHours,
        grantId: grant._id.toString(),
        modified:
          decision.permissionLevel !== request.permissionLevel ||
          decision.durationHours !== request.durationHours,
      },
      ip: actor.ip,
    });
    if (!decision.automatic) {
      await notify({
        organizationId: actor.organizationId,
        userIds: [request.requesterId],
        type: 'request_approved',
        title: `Your request for ${resource.name} was approved`,
        body:
          resource.mechanism === 'direct'
            ? 'GitHub will send you an invitation. Access starts when you accept it.'
            : 'You can use it now.',
        link: 'my-access',
      });
    }
  } catch (error) {
    await AccessRequestModel.updateOne(
      { _id: request._id },
      { status: previous.status, isOpen: true, $unset: { decision: '' } },
    );
    throw error;
  }
}

export async function approveRequest(actor: Actor, requestId: string, input: ApproveRequestInput) {
  const request = await loadReviewableRequest(actor, requestId);
  const resource = await loadResourceForDecision(request);

  const permissionLevel = input.permissionLevel ?? request.permissionLevel;
  const durationHours = input.durationHours ?? request.durationHours;
  if (!resource.permissionLevels.includes(permissionLevel)) {
    throw validationFailed([
      {
        in: 'body',
        path: 'permissionLevel',
        message: `must be one of: ${resource.permissionLevels.join(', ')}`,
      },
    ]);
  }
  if (durationHours > resource.policy.maxDurationHours) {
    throw validationFailed([
      {
        in: 'body',
        path: 'durationHours',
        message: `cannot exceed ${resource.policy.maxDurationHours} hours for this resource`,
      },
    ]);
  }

  // Changing a GitHub permission level on renewal would need a second provider call, so it is not offered.
  if (
    request.type === 'renewal' &&
    resource.direct &&
    permissionLevel !== request.permissionLevel
  ) {
    throw validationFailed([
      {
        in: 'body',
        path: 'permissionLevel',
        message: 'cannot be changed when renewing GitHub access',
      },
    ]);
  }
  if (input.dailyRequestLimit !== undefined && !resource.gateway) {
    throw validationFailed([
      { in: 'body', path: 'dailyRequestLimit', message: 'only applies to gateway resources' },
    ]);
  }
  if (
    resource.gateway &&
    input.dailyRequestLimit !== undefined &&
    input.dailyRequestLimit > resource.gateway.dailyRequestLimit
  ) {
    throw validationFailed([
      {
        in: 'body',
        path: 'dailyRequestLimit',
        message: `cannot exceed ${resource.gateway.dailyRequestLimit} requests per day for this resource`,
      },
    ]);
  }

  await approveWithClaim(actor, request, resource, {
    decidedBy: actor.userId,
    permissionLevel,
    durationHours,
    dailyRequestLimit: input.dailyRequestLimit,
    note: input.note,
    automatic: false,
  });
  return presentOne(requestId);
}

/** Used when the resource policy needs no approval. The requester is recorded as the decider. */
export async function approveRequestAutomatically(
  actor: Actor,
  request: AccessRequestRecord,
  resource: ResourceRecord,
) {
  await approveWithClaim(actor, request, resource, {
    decidedBy: actor.userId,
    permissionLevel: request.permissionLevel,
    durationHours: request.durationHours,
    automatic: true,
  });
  return (await AccessRequestModel.findById(request._id).lean()) ?? request;
}

export async function rejectRequest(actor: Actor, requestId: string, note: string) {
  const request = await loadReviewableRequest(actor, requestId);
  const rejected = await AccessRequestModel.findOneAndUpdate(
    {
      _id: request._id,
      organizationId: actor.organizationId,
      status: { $in: OPEN_REQUEST_STATUSES },
    },
    {
      status: 'rejected',
      isOpen: false,
      decision: { decidedBy: actor.userId, decidedAt: new Date(), note, automatic: false },
    },
    { returnDocument: 'after' },
  );
  if (!rejected) throw conflict('This request has already been decided.');

  await notify({
    organizationId: actor.organizationId,
    userIds: [request.requesterId],
    type: 'request_rejected',
    title: 'Your access request was rejected',
    body: note,
    link: 'my-access',
  });
  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: 'request.rejected',
    targetType: 'request',
    targetId: request._id,
    metadata: { requester: request.requesterId.toString(), note },
    ip: actor.ip,
  });
  return presentOne(requestId);
}

export async function requestMoreInfo(actor: Actor, requestId: string, message: string) {
  const request = await loadReviewableRequest(actor, requestId);
  const updated = await AccessRequestModel.findOneAndUpdate(
    { _id: request._id, organizationId: actor.organizationId, status: 'pending' },
    {
      status: 'needs_info',
      $push: {
        thread: { authorId: actor.userId, kind: 'info_request', message, createdAt: new Date() },
      },
    },
    { returnDocument: 'after' },
  );
  if (!updated) throw conflict('Information can only be requested on a pending request.');

  await notify({
    organizationId: actor.organizationId,
    userIds: [request.requesterId],
    type: 'request_info_requested',
    title: 'A reviewer has a question about your request',
    body: message,
    link: 'my-access',
  });
  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: 'request.info_requested',
    targetType: 'request',
    targetId: request._id,
    metadata: { requester: request.requesterId.toString() },
    ip: actor.ip,
  });
  return presentOne(requestId);
}

async function presentOne(requestId: string) {
  const request = await AccessRequestModel.findById(requestId).lean();
  if (!request) throw notFound('Request');
  return (await presentRequests([request]))[0];
}
