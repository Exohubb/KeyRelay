/**
 * Virtual API keys: creation, listing and revocation.
 * A key is shown once. It only works while its grant is active, so revoking or expiring the grant
 * disables the key without any extra step.
 */
import type { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { generateToken, sha256Hex } from '../../shared/crypto/tokens.js';
import { conflict, notFound } from '../../shared/errors.js';
import type { Actor } from '../../shared/requestContext.js';
import { recordAudit } from '../audit/audit.service.js';
import { AccessGrantModel } from '../grants/accessGrant.model.js';
import { getManagedUserIds } from '../requests/reviewScope.js';
import { ResourceModel } from '../resources/resource.model.js';
import { CredentialModel } from '../vault/credential.model.js';
import { VirtualKeyModel, type VirtualKeyRecord } from './virtualKey.model.js';

export const VIRTUAL_KEY_PREFIX = 'kr_live_';

const toPublicKey = (key: VirtualKeyRecord) => ({
  id: key._id.toString(),
  grantId: key.grantId.toString(),
  hint: key.hint,
  status: key.status,
  createdAt: key.createdAt,
  lastUsedAt: key.lastUsedAt ?? null,
  revokedAt: key.revokedAt ?? null,
});

export const gatewayBaseUrl = () => `${env.PUBLIC_API_URL.replace(/\/$/, '')}/gateway/v1`;

/** Creates a key for the caller's own active gateway grant, replacing any earlier active key. */
export async function createVirtualKey(actor: Actor, grantId: string) {
  const grant = await AccessGrantModel.findOne({
    _id: grantId,
    organizationId: actor.organizationId,
    userId: actor.userId,
  }).lean();
  if (!grant) throw notFound('Access grant');
  if (grant.mechanism !== 'gateway')
    throw conflict('API keys are only available for gateway resources.');
  if (grant.status !== 'active' || grant.expiresAt <= new Date()) {
    throw conflict('This access is no longer active, so a key cannot be created.');
  }

  const resource = await ResourceModel.findOne({
    _id: grant.resourceId,
    organizationId: actor.organizationId,
    status: 'active',
  }).lean();
  if (!resource) throw conflict('This resource is no longer available.');
  const hasCredential = await CredentialModel.exists({
    organizationId: actor.organizationId,
    resourceId: resource._id,
  });
  if (!hasCredential)
    throw conflict('This resource is not set up yet. Ask an admin to add its credential.');

  const rawKey = `${VIRTUAL_KEY_PREFIX}${generateToken(32)}`;
  const replaced = await VirtualKeyModel.updateMany(
    { grantId: grant._id, status: 'active' },
    { status: 'revoked', revokedAt: new Date(), revokedBy: actor.userId },
  );

  const created = await VirtualKeyModel.create({
    organizationId: actor.organizationId,
    userId: actor.userId,
    resourceId: grant.resourceId,
    grantId: grant._id,
    keyHash: sha256Hex(rawKey),
    hint: `${rawKey.slice(0, VIRTUAL_KEY_PREFIX.length + 4)}…${rawKey.slice(-4)}`,
  }).catch((error: unknown) => {
    // Two requests created a key at the same instant; only one active key per grant is allowed.
    if ((error as { code?: number }).code === 11000)
      throw conflict('A key was just created. Refresh and try again.');
    throw error;
  });

  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: replaced.modifiedCount > 0 ? 'virtual_key.rotated' : 'virtual_key.created',
    targetType: 'virtual_key',
    targetId: created._id,
    metadata: { resource: resource.name, grantId: grant._id.toString() },
    ip: actor.ip,
  });
  return { ...toPublicKey(created), key: rawKey, gatewayBaseUrl: gatewayBaseUrl() };
}

export async function listMyKeys(actor: Actor) {
  const keys = await VirtualKeyModel.find({
    organizationId: actor.organizationId,
    userId: actor.userId,
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return keys.map(toPublicKey);
}

/** A person can revoke their own key. Admins and managers can revoke keys of people in their scope. */
export async function revokeVirtualKey(actor: Actor, keyId: string) {
  const key = await VirtualKeyModel.findOne({ _id: keyId, organizationId: actor.organizationId });
  if (!key) throw notFound('API key');

  if (!key.userId.equals(actor.userId)) {
    if (actor.role === 'employee') throw notFound('API key');
    if (actor.role === 'manager') {
      const team = await getManagedUserIds(actor.organizationId, actor.userId);
      if (!team.some((id) => id.equals(key.userId))) throw notFound('API key');
    }
  }

  const revoked = await VirtualKeyModel.findOneAndUpdate(
    { _id: key._id, status: 'active' },
    { status: 'revoked', revokedAt: new Date(), revokedBy: actor.userId },
    { returnDocument: 'after' },
  );
  if (revoked) {
    await recordAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.userId,
      action: 'virtual_key.revoked',
      targetType: 'virtual_key',
      targetId: key._id,
      metadata: { owner: key.userId.toString() },
      ip: actor.ip,
    });
  }
  return toPublicKey(revoked ?? key);
}

/** Called when a grant ends early so its key stops working immediately. */
export async function revokeKeysForGrant(grantId: Types.ObjectId, revokedBy: Types.ObjectId) {
  await VirtualKeyModel.updateMany(
    { grantId, status: 'active' },
    { status: 'revoked', revokedAt: new Date(), revokedBy },
  );
}
