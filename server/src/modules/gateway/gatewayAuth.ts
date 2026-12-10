/**
 * Authenticates a gateway request from its virtual key and confirms the person still has the right
 * to use the resource. Everything is re-checked on every request, so revocation, expiry,
 * offboarding and archiving take effect immediately without waiting for background jobs.
 */
import type { Request } from 'express';
import { sha256Hex } from '../../shared/crypto/tokens.js';
import { AppError } from '../../shared/errors.js';
import { GATEWAY_PROVIDERS, type GatewayProvider } from '../../providers/gatewayProviders.js';
import { AccessGrantModel, type AccessGrantRecord } from '../grants/accessGrant.model.js';
import { MembershipModel } from '../members/membership.model.js';
import { ResourceModel, type ResourceRecord } from '../resources/resource.model.js';
import { VirtualKeyModel, type VirtualKeyRecord } from './virtualKey.model.js';
import { VIRTUAL_KEY_PREFIX } from './virtualKeys.service.js';

export interface GatewayContext {
  key: VirtualKeyRecord;
  grant: AccessGrantRecord;
  resource: ResourceRecord & { gateway: NonNullable<ResourceRecord['gateway']> };
  provider: GatewayProvider;
}

const invalidKey = () => new AppError(401, 'UNAUTHENTICATED', 'Invalid API key.');
const accessEnded = (message: string) => new AppError(403, 'FORBIDDEN', message);

/** Reads the key from `Authorization: Bearer ...` (the OpenAI convention). Query strings are never used. */
export function extractVirtualKey(req: Request): string {
  const header = req.get('authorization');
  const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;
  const key = match?.[1];
  if (!key || !key.startsWith(VIRTUAL_KEY_PREFIX)) throw invalidKey();
  return key;
}

export async function authenticateVirtualKey(rawKey: string): Promise<GatewayContext> {
  const key = await VirtualKeyModel.findOne({ keyHash: sha256Hex(rawKey) }).lean();
  if (!key) throw invalidKey();
  if (key.status !== 'active') throw accessEnded('This API key has been revoked.');

  const now = new Date();
  const [grant, membership, resource] = await Promise.all([
    AccessGrantModel.findOne({ _id: key.grantId, organizationId: key.organizationId }).lean(),
    MembershipModel.findOne({
      organizationId: key.organizationId,
      userId: key.userId,
      status: 'active',
    })
      .select('role')
      .lean(),
    ResourceModel.findOne({ _id: key.resourceId, organizationId: key.organizationId }).lean(),
  ]);

  if (!membership) throw accessEnded('Your access to this workspace has ended.');
  // A key issued before someone became an admin stops working: admins manage, they do not use.
  if (membership.role === 'admin') throw accessEnded('Admins cannot use gateway keys.');
  if (!grant || grant.status === 'revoked')
    throw accessEnded('Your access to this resource was revoked.');
  if (grant.status !== 'active' || grant.expiresAt <= now)
    throw accessEnded('Your access to this resource has expired.');
  if (!resource || resource.status !== 'active' || !resource.gateway) {
    throw accessEnded('This resource is no longer available.');
  }

  return {
    key,
    grant,
    resource: resource as GatewayContext['resource'],
    provider: GATEWAY_PROVIDERS[resource.gateway.provider],
  };
}
