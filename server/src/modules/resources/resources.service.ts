/**
 * Resource catalog: creation, policy updates, archiving and department-scoped visibility.
 * Each resource listing also reports the caller's own access and open request, so the UI shows
 * the right action without extra requests.
 */
import type { Types } from 'mongoose';
import { notFound, validationFailed } from '../../shared/errors.js';
import { toSkipLimit } from '../../shared/pagination.js';
import { escapeRegex } from '../../shared/regex.js';
import type { Actor } from '../../shared/requestContext.js';
import { recordAudit } from '../audit/audit.service.js';
import { DepartmentModel } from '../departments/department.model.js';
import { AccessGrantModel } from '../grants/accessGrant.model.js';
import { effectiveGrantStatus } from '../grants/grantLifecycle.js';
import { AccessRequestModel } from '../requests/accessRequest.model.js';
import { resourcesWithCredentials } from '../vault/credentialQueries.js';
import { GITHUB_PERMISSIONS } from '../../providers/githubAdapter.js';
import { AVAILABLE_MECHANISMS } from './resource.constants.js';
import { ResourceModel, type ResourceRecord } from './resource.model.js';
import type {
  CreateResourceInput,
  ListResourcesQuery,
  UpdateResourceInput,
} from './resources.schemas.js';

type ResourceView = Pick<
  ResourceRecord,
  | '_id'
  | 'name'
  | 'description'
  | 'category'
  | 'provider'
  | 'mechanism'
  | 'permissionLevels'
  | 'policy'
  | 'allowedDepartmentIds'
  | 'gateway'
  | 'direct'
  | 'credentialRejectedAt'
  | 'status'
>;

const toPublicResource = (resource: ResourceView, hasCredential: boolean) => ({
  id: resource._id.toString(),
  name: resource.name,
  description: resource.description,
  category: resource.category,
  provider: resource.provider ?? null,
  mechanism: resource.mechanism,
  permissionLevels: resource.permissionLevels,
  maxDurationHours: resource.policy.maxDurationHours,
  requiresApproval: resource.policy.requiresApproval,
  allowedDepartmentIds: resource.allowedDepartmentIds.map(String),
  gateway: resource.gateway
    ? {
        provider: resource.gateway.provider,
        allowedModels: resource.gateway.allowedModels,
        requestsPerMinute: resource.gateway.requestsPerMinute,
        dailyRequestLimit: resource.gateway.dailyRequestLimit,
      }
    : null,
  direct: resource.direct
    ? {
        provider: resource.direct.provider,
        owner: resource.direct.owner,
        repo: resource.direct.repo,
      }
    : null,
  /** False until a credential is stored: access to such a resource cannot be delivered yet. */
  ready: hasCredential,
  credentialRejectedAt: resource.credentialRejectedAt ?? null,
  status: resource.status,
});

/** Admins see everything. Others see unrestricted resources and those open to their department. */
export function visibilityFilter(actor: Actor): Record<string, unknown> {
  if (actor.role === 'admin') return {};
  const unrestricted = { allowedDepartmentIds: { $size: 0 } };
  return actor.departmentId
    ? { $or: [unrestricted, { allowedDepartmentIds: actor.departmentId }] }
    : unrestricted;
}

export function canRequestResource(
  actor: Actor,
  resource: Pick<ResourceRecord, 'allowedDepartmentIds'>,
): boolean {
  if (resource.allowedDepartmentIds.length === 0) return true;
  return (
    actor.departmentId !== null &&
    resource.allowedDepartmentIds.some((id) => id.equals(actor.departmentId!))
  );
}

async function assertDepartmentsBelongToOrganization(
  organizationId: Types.ObjectId,
  departmentIds: string[],
) {
  if (departmentIds.length === 0) return;
  const found = await DepartmentModel.countDocuments({
    organizationId,
    _id: { $in: departmentIds },
  });
  if (found !== new Set(departmentIds).size) {
    throw validationFailed([
      {
        in: 'body',
        path: 'allowedDepartmentIds',
        message: 'must be departments of this organization',
      },
    ]);
  }
}

function assertMechanismAvailable(mechanism: string) {
  if (!(AVAILABLE_MECHANISMS as readonly string[]).includes(mechanism)) {
    throw validationFailed([
      {
        in: 'body',
        path: 'mechanism',
        message: `"${mechanism}" access is not available yet. Use vault or gateway.`,
      },
    ]);
  }
}

function assertDirectConfig(mechanism: string, direct: unknown, levels: string[]) {
  if (mechanism === 'direct' && !direct) {
    throw validationFailed([
      { in: 'body', path: 'direct', message: 'choose the GitHub repository to manage' },
    ]);
  }
  if (mechanism !== 'direct' && direct) {
    throw validationFailed([
      { in: 'body', path: 'direct', message: 'only applies to direct-access resources' },
    ]);
  }
  if (
    mechanism === 'direct' &&
    !levels.every((level) => (GITHUB_PERMISSIONS as readonly string[]).includes(level))
  ) {
    throw validationFailed([
      {
        in: 'body',
        path: 'permissionLevels',
        message: `GitHub access only supports: ${GITHUB_PERMISSIONS.join(', ')}`,
      },
    ]);
  }
}

function assertGatewayConfig(mechanism: string, gateway: unknown) {
  if (mechanism === 'gateway' && !gateway) {
    throw validationFailed([
      { in: 'body', path: 'gateway', message: 'choose the provider the gateway forwards to' },
    ]);
  }
  if (mechanism !== 'gateway' && gateway) {
    throw validationFailed([
      { in: 'body', path: 'gateway', message: 'only applies to gateway resources' },
    ]);
  }
}

const policyFromInput = (input: { maxDurationHours: number; requiresApproval: boolean }) => ({
  maxDurationHours: input.maxDurationHours,
  requiresApproval: input.requiresApproval,
});

export async function createResource(actor: Actor, input: CreateResourceInput) {
  assertMechanismAvailable(input.mechanism);
  assertGatewayConfig(input.mechanism, input.gateway);
  assertDirectConfig(input.mechanism, input.direct, input.permissionLevels);
  await assertDepartmentsBelongToOrganization(actor.organizationId, input.allowedDepartmentIds);

  const resource = await ResourceModel.create({
    organizationId: actor.organizationId,
    name: input.name,
    description: input.description,
    category: input.category,
    provider: input.provider,
    mechanism: input.mechanism,
    permissionLevels: input.permissionLevels,
    policy: policyFromInput(input),
    allowedDepartmentIds: input.allowedDepartmentIds,
    gateway: input.gateway,
    direct: input.direct,
    createdBy: actor.userId,
  }).catch((error: unknown) => {
    if ((error as { code?: number }).code === 11000) {
      throw validationFailed([
        { in: 'body', path: 'name', message: 'a resource with this name already exists' },
      ]);
    }
    throw error;
  });

  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: 'resource.created',
    targetType: 'resource',
    targetId: resource._id,
    metadata: { name: resource.name, mechanism: resource.mechanism },
    ip: actor.ip,
  });
  return toPublicResource(resource, false);
}

export async function updateResource(actor: Actor, resourceId: string, input: UpdateResourceInput) {
  const resource = await ResourceModel.findOne({
    _id: resourceId,
    organizationId: actor.organizationId,
  });
  if (!resource) throw notFound('Resource');

  if (resource.mechanism === 'direct' && input.permissionLevels) {
    assertDirectConfig('direct', resource.direct, input.permissionLevels);
  }
  if (input.allowedDepartmentIds)
    await assertDepartmentsBelongToOrganization(actor.organizationId, input.allowedDepartmentIds);

  const { maxDurationHours, requiresApproval, gateway, ...direct } = input;
  resource.set(direct);
  if (gateway) {
    if (!resource.gateway) {
      throw validationFailed([
        { in: 'body', path: 'gateway', message: 'only applies to gateway resources' },
      ]);
    }
    resource.gateway = {
      provider: resource.gateway.provider,
      allowedModels: gateway.allowedModels ?? resource.gateway.allowedModels,
      requestsPerMinute: gateway.requestsPerMinute ?? resource.gateway.requestsPerMinute,
      dailyRequestLimit: gateway.dailyRequestLimit ?? resource.gateway.dailyRequestLimit,
    };
  }
  if (maxDurationHours !== undefined) resource.policy.maxDurationHours = maxDurationHours;
  if (requiresApproval !== undefined) resource.policy.requiresApproval = requiresApproval;

  await resource.save().catch((error: unknown) => {
    if ((error as { code?: number }).code === 11000) {
      throw validationFailed([
        { in: 'body', path: 'name', message: 'a resource with this name already exists' },
      ]);
    }
    throw error;
  });

  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: input.status === 'archived' ? 'resource.archived' : 'resource.updated',
    targetType: 'resource',
    targetId: resource._id,
    metadata: { ...input },
    ip: actor.ip,
  });
  const withCredential = await resourcesWithCredentials(actor.organizationId, [resource._id]);
  return toPublicResource(resource, withCredential.has(resource._id.toString()));
}

/** Attaches the caller's grant and open request to each resource. */
async function withMyAccess(actor: Actor, resources: ResourceView[]) {
  const ids = resources.map((resource) => resource._id);
  const [withCredential, grants, requests] = await Promise.all([
    resourcesWithCredentials(actor.organizationId, ids),
    AccessGrantModel.find({
      organizationId: actor.organizationId,
      userId: actor.userId,
      resourceId: { $in: ids },
      isLive: true,
    }).lean(),
    AccessRequestModel.find({
      organizationId: actor.organizationId,
      requesterId: actor.userId,
      resourceId: { $in: ids },
      isOpen: true,
    }).lean(),
  ]);
  const grantByResource = new Map(grants.map((grant) => [grant.resourceId.toString(), grant]));
  const requestByResource = new Map(
    requests.map((request) => [request.resourceId.toString(), request]),
  );
  const now = new Date();

  return resources.map((resource) => {
    const grant = grantByResource.get(resource._id.toString());
    const request = requestByResource.get(resource._id.toString());
    return {
      ...toPublicResource(resource, withCredential.has(resource._id.toString())),
      myAccess: grant
        ? {
            grantId: grant._id.toString(),
            status: effectiveGrantStatus(grant, now),
            permissionLevel: grant.permissionLevel,
            expiresAt: grant.expiresAt,
          }
        : null,
      myOpenRequest: request
        ? { id: request._id.toString(), status: request.status, type: request.type }
        : null,
    };
  });
}

export async function listResources(actor: Actor, query: ListResourcesQuery) {
  // Archived resources are only visible to admins, who can restore them.
  const status = actor.role === 'admin' ? query.status : 'active';
  const filter: Record<string, unknown> = {
    organizationId: actor.organizationId,
    ...visibilityFilter(actor),
  };
  if (status) filter.status = status;
  if (query.category) filter.category = query.category;
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$and = [{ $or: [{ name: pattern }, { description: pattern }, { provider: pattern }] }];
  }

  const { skip, limit } = toSkipLimit(query);
  const [resources, total] = await Promise.all([
    ResourceModel.find(filter)
      .sort({ name: 1 })
      .skip(skip)
      .limit(limit)
      .collation({ locale: 'en', strength: 2 })
      .lean(),
    ResourceModel.countDocuments(filter),
  ]);
  return { items: await withMyAccess(actor, resources), total };
}

export async function getVisibleResource(actor: Actor, resourceId: string) {
  const resource = await ResourceModel.findOne({
    _id: resourceId,
    organizationId: actor.organizationId,
    ...(actor.role === 'admin' ? {} : { status: 'active' }),
    ...visibilityFilter(actor),
  }).lean();
  if (!resource) throw notFound('Resource');
  return resource;
}
