/**
 * Shapes access requests for API responses, resolving resource and user names in two queries.
 */
import { ResourceModel } from '../resources/resource.model.js';
import { UserModel } from '../users/user.model.js';
import type { AccessRequestRecord } from './accessRequest.model.js';

export async function presentRequests(requests: AccessRequestRecord[]) {
  const authorIds = requests.flatMap((request) => [
    request.requesterId,
    ...request.thread.map((m) => m.authorId),
  ]);
  const [users, resources] = await Promise.all([
    UserModel.find({ _id: { $in: authorIds } })
      .select('name email')
      .lean(),
    ResourceModel.find({ _id: { $in: requests.map((r) => r.resourceId) } })
      .select('name provider policy permissionLevels mechanism gateway')
      .lean(),
  ]);
  const userById = new Map(users.map((u) => [u._id.toString(), u]));
  const resourceById = new Map(resources.map((r) => [r._id.toString(), r]));

  return requests.map((request) => {
    const resource = resourceById.get(request.resourceId.toString());
    const requester = userById.get(request.requesterId.toString());
    return {
      id: request._id.toString(),
      type: request.type,
      status: request.status,
      permissionLevel: request.permissionLevel,
      durationHours: request.durationHours,
      reason: request.reason,
      createdAt: request.createdAt,
      resource: {
        id: request.resourceId.toString(),
        name: resource?.name ?? 'Deleted resource',
        provider: resource?.provider ?? null,
        permissionLevels: resource?.permissionLevels ?? [],
        maxDurationHours: resource?.policy.maxDurationHours ?? 0,
        mechanism: resource?.mechanism ?? 'vault',
        gatewayDailyRequestLimit: resource?.gateway?.dailyRequestLimit ?? null,
      },
      requester: {
        id: request.requesterId.toString(),
        name: requester?.name ?? 'Unknown user',
        email: requester?.email ?? '',
      },
      thread: request.thread.map((m) => ({
        author: {
          id: m.authorId.toString(),
          name: userById.get(m.authorId.toString())?.name ?? 'Unknown user',
        },
        kind: m.kind,
        message: m.message,
        createdAt: m.createdAt,
      })),
      decision: request.decision?.decidedAt
        ? {
            decidedAt: request.decision.decidedAt,
            note: request.decision.note ?? null,
            permissionLevel: request.decision.permissionLevel ?? null,
            durationHours: request.decision.durationHours ?? null,
            automatic: request.decision.automatic ?? false,
          }
        : null,
    };
  });
}
