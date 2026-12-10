/**
 * Encrypted credential vault: versioned storage, controlled retrieval and provider verification.
 *
 * - Secrets are encrypted with AES-256-GCM bound to their organization, resource and version.
 * - Only "vault" resources can be revealed, and only to an admin or someone with active access.
 *   Credentials of "gateway" resources are never revealed to anyone through the API.
 * - A reveal writes its audit entry first, so there is no retrieval without a trail.
 */
import type { Types } from 'mongoose';
import { conflict, notFound, rateLimited, upstreamError, forbidden } from '../../shared/errors.js';
import { secretEncryptor } from '../../shared/crypto/encryption.js';
import type { Actor } from '../../shared/requestContext.js';
import type { AppDeps } from '../../appDeps.js';
import { GATEWAY_PROVIDERS } from '../../providers/gatewayProviders.js';
import { createGithubClient } from '../../providers/githubAdapter.js';
import { recordAudit } from '../audit/audit.service.js';
import { findUsableGrant } from '../grants/grants.service.js';
import { ResourceModel } from '../resources/resource.model.js';
import { getVisibleResource } from '../resources/resources.service.js';
import { UserModel } from '../users/user.model.js';
import { CredentialModel } from './credential.model.js';

const REVEALS_PER_MINUTE = 10;
const VERIFY_TIMEOUT_MS = 15_000;

const aadFor = (
  organizationId: Types.ObjectId | string,
  resourceId: Types.ObjectId | string,
  version: number,
) => `credential:${organizationId}:${resourceId}:${version}`;

/** Shows at most the last four characters, and nothing for short secrets. */
export function maskSecret(secret: string): string {
  return secret.length >= 12 ? `••••${secret.slice(-4)}` : '••••••••';
}

async function loadManagedResource(actor: Actor, resourceId: string) {
  const resource = await ResourceModel.findOne({
    _id: resourceId,
    organizationId: actor.organizationId,
  });
  if (!resource) throw notFound('Resource');
  return resource;
}

export async function saveCredential(actor: Actor, resourceId: string, rawSecret: string) {
  const resource = await loadManagedResource(actor, resourceId);
  const secret = rawSecret.trim();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = await CredentialModel.findOne({
      organizationId: actor.organizationId,
      resourceId: resource._id,
    })
      .sort({ version: -1 })
      .select('version')
      .lean();
    const version = (latest?.version ?? 0) + 1;
    try {
      const encrypted = secretEncryptor.encrypt(
        secret,
        aadFor(actor.organizationId, resource._id, version),
      );
      const saved = await CredentialModel.create({
        organizationId: actor.organizationId,
        resourceId: resource._id,
        version,
        ...encrypted,
        preview: maskSecret(secret),
        createdBy: actor.userId,
      });
      await ResourceModel.updateOne({ _id: resource._id }, { credentialRejectedAt: null });
      await recordAudit({
        organizationId: actor.organizationId,
        actorUserId: actor.userId,
        action: version === 1 ? 'credential.created' : 'credential.rotated',
        targetType: 'resource',
        targetId: resource._id,
        metadata: { resource: resource.name, version },
        ip: actor.ip,
      });
      return { version: saved.version, preview: saved.preview, createdAt: saved.createdAt };
    } catch (error) {
      // Another admin saved the same version number first: take the next one.
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }
  throw conflict('The credential was updated by someone else at the same time. Try again.');
}

export async function listCredentialVersions(actor: Actor, resourceId: string) {
  const resource = await loadManagedResource(actor, resourceId);
  const versions = await CredentialModel.find({
    organizationId: actor.organizationId,
    resourceId: resource._id,
  })
    .sort({ version: -1 })
    .limit(20)
    .lean();
  const authors = await UserModel.find({ _id: { $in: versions.map((v) => v.createdBy) } })
    .select('name')
    .lean();
  const nameById = new Map(authors.map((u) => [u._id.toString(), u.name]));

  return versions.map((version, index) => ({
    version: version.version,
    preview: version.preview,
    createdAt: version.createdAt,
    createdBy: nameById.get(version.createdBy.toString()) ?? 'Unknown user',
    current: index === 0,
  }));
}

/** Decrypts the current credential for server-side use (the gateway). Never sent to clients. */
export async function getCurrentSecret(organizationId: Types.ObjectId, resourceId: Types.ObjectId) {
  const current = await CredentialModel.findOne({ organizationId, resourceId })
    .sort({ version: -1 })
    .lean();
  if (!current) return null;
  return {
    version: current.version,
    secret: secretEncryptor.decrypt(current, aadFor(organizationId, resourceId, current.version)),
  };
}

export async function revealCredential(
  actor: Actor,
  resourceId: string,
  deps: Pick<AppDeps, 'rateLimiter'>,
) {
  const resource = await getVisibleResource(actor, resourceId);
  if (resource.mechanism !== 'vault') {
    throw conflict(
      'This credential is used by KeyRelay to manage access. It is never shown to anyone.',
    );
  }

  // Nobody views a stored secret without an active grant, admins included: they store credentials
  // and manage who may use them, but do not use them.
  if (actor.role === 'admin') throw forbidden('Admins manage credentials but cannot view them.');
  const grant = await findUsableGrant(actor.organizationId, actor.userId, resource._id);
  if (!grant) throw forbidden('You need active access to this resource to view its credential.');

  const limit = await deps.rateLimiter
    .hit(`reveal:${actor.userId}`, REVEALS_PER_MINUTE, 60)
    .catch(() => null);
  if (!limit) throw upstreamError('Credential access is temporarily unavailable.');
  if (!limit.allowed) throw rateLimited('You are viewing credentials too quickly. Wait a moment.');

  const current = await getCurrentSecret(actor.organizationId, resource._id);
  if (!current) throw conflict('No credential has been stored for this resource yet.');

  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: 'credential.revealed',
    targetType: 'resource',
    targetId: resource._id,
    metadata: { resource: resource.name, version: current.version },
    ip: actor.ip,
  });
  return { secret: current.secret, version: current.version };
}

/** Confirms the stored GitHub token can see the repository. */
async function verifyGithubToken(
  actor: Actor,
  resource: {
    _id: Types.ObjectId;
    name: string;
    direct?: { owner: string; repo: string } | undefined;
  },
  current: { secret: string; version: number },
  deps: Pick<AppDeps, 'fetchImpl'>,
) {
  const client = createGithubClient({ fetchImpl: deps.fetchImpl, token: current.secret });
  const result = await client.verify({
    owner: resource.direct!.owner,
    repo: resource.direct!.repo,
  });
  const status: 'valid' | 'rejected' | 'unavailable' = result.ok
    ? 'valid'
    : /rejected|find the repository/i.test(result.message)
      ? 'rejected'
      : 'unavailable';
  if (status !== 'unavailable') {
    await ResourceModel.updateOne(
      { _id: resource._id },
      { credentialRejectedAt: status === 'rejected' ? new Date() : null },
    );
  }
  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: 'credential.verified',
    targetType: 'resource',
    targetId: resource._id,
    metadata: { resource: resource.name, version: current.version, result: status },
    ip: actor.ip,
  });
  return { status, message: result.message, version: current.version };
}

/** Checks the stored credential with the provider. Gateway and GitHub resources only. */
export async function verifyCredential(
  actor: Actor,
  resourceId: string,
  deps: Pick<AppDeps, 'fetchImpl'>,
) {
  const resource = await loadManagedResource(actor, resourceId);
  if (!resource.gateway && !resource.direct) {
    throw conflict('Connection checks are only available for gateway and GitHub resources.');
  }
  const current = await getCurrentSecret(actor.organizationId, resource._id);
  if (!current) throw conflict('Save a credential first.');
  if (resource.direct) return verifyGithubToken(actor, resource, current, deps);
  const provider = GATEWAY_PROVIDERS[resource.gateway!.provider];

  let status: 'valid' | 'rejected' | 'unavailable';
  let message: string;
  try {
    const response = await deps.fetchImpl(`${provider.baseUrl}/models`, {
      headers: { Authorization: `Bearer ${current.secret}` },
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
      redirect: 'manual',
    });
    const body = response.ok ? '' : await response.text();
    if (response.ok) {
      status = 'valid';
      message = `${provider.label} accepted the credential.`;
    } else if (provider.isCredentialFailure(response.status, body)) {
      status = 'rejected';
      message = `${provider.label} rejected the credential. Check the key and save a new version.`;
    } else {
      status = 'unavailable';
      message = `${provider.label} answered with status ${response.status}. Try again later.`;
    }
  } catch {
    status = 'unavailable';
    message = `Could not reach ${provider.label}. Try again later.`;
  }

  if (status !== 'unavailable') {
    await ResourceModel.updateOne(
      { _id: resource._id },
      { credentialRejectedAt: status === 'rejected' ? new Date() : null },
    );
  }
  await recordAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: 'credential.verified',
    targetType: 'resource',
    targetId: resource._id,
    metadata: { resource: resource.name, version: current.version, result: status },
    ip: actor.ip,
  });
  return { status, message, version: current.version };
}
