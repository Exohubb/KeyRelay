/**
 * Read-only credential lookups that other modules need without depending on the vault service.
 */
import type { Types } from 'mongoose';
import { CredentialModel } from './credential.model.js';

/** Which of the given resources have a stored credential. */
export async function resourcesWithCredentials(
  organizationId: Types.ObjectId,
  resourceIds: Types.ObjectId[],
): Promise<Set<string>> {
  const found = await CredentialModel.distinct('resourceId', {
    organizationId,
    resourceId: { $in: resourceIds },
  });
  return new Set(found.map(String));
}

export async function hasCredential(
  organizationId: Types.ObjectId,
  resourceId: Types.ObjectId,
): Promise<boolean> {
  return Boolean(await CredentialModel.exists({ organizationId, resourceId }));
}
