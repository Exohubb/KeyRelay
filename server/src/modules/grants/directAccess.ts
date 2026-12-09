/**
 * Provider-side (direct) access: GitHub repository collaborators.
 *
 * A direct grant is only "active" once GitHub confirms the person is a collaborator, and only
 * "revoked" or "expired" once GitHub confirms they no longer are. Work is driven by the worker,
 * one step at a time, and every step can be repeated safely:
 * - inviting an existing collaborator or a pending invitee changes nothing
 * - removing someone who is already gone succeeds
 * - a step claims the grant with a short lease, so two workers never act on it together
 */
import type { Types } from 'mongoose';
import {
  createGithubClient,
  type GithubClient,
  type GithubTarget,
} from '../../providers/githubAdapter.js';
import { logger } from '../../shared/logger.js';
import { recordAudit } from '../audit/audit.service.js';
import { revokeKeysForGrant } from '../gateway/virtualKeys.service.js';
import { adminIds, notify } from '../notifications/notifications.service.js';
import { ResourceModel } from '../resources/resource.model.js';
import { getCurrentSecret } from '../vault/vault.service.js';
import { AccessGrantModel, type AccessGrantRecord } from './accessGrant.model.js';

export const SYNC_LEASE_SECONDS = 120;
const POLL_SECONDS = 60;
const BACKOFF_BASE_SECONDS = 30;
const BACKOFF_CAP_SECONDS = 3600;
const MAX_PROVISION_ATTEMPTS = 6;
const STALL_AFTER_ATTEMPTS = 6;

const after = (now: Date, seconds: number) => new Date(now.getTime() + seconds * 1000);
/** 30s, 60s, 2m, 4m ... up to one hour. */
export const backoffSeconds = (attempts: number) =>
  Math.min(BACKOFF_BASE_SECONDS * 2 ** Math.max(0, attempts - 1), BACKOFF_CAP_SECONDS);

type EndReason = NonNullable<NonNullable<AccessGrantRecord['sync']>['endReason']>;
export type Fetch = typeof fetch;

/** Starts provider-side removal. Safe to call again: it only acts on grants that are still live. */
export async function beginProviderRevocation(
  grantId: Types.ObjectId,
  reason: EndReason,
  now = new Date(),
) {
  return AccessGrantModel.findOneAndUpdate(
    { _id: grantId, mechanism: 'direct', status: { $in: ['approved', 'provisioning', 'active'] } },
    {
      status: 'revocation_pending',
      'sync.phase': 'revoke',
      'sync.attempts': 0,
      'sync.nextAttemptAt': now,
      'sync.endReason': reason,
      'sync.stalled': false,
      $unset: { 'sync.lastError': '' },
    },
    { returnDocument: 'after' },
  );
}

type Context =
  | { ok: true; resourceName: string; target: GithubTarget; client: GithubClient }
  | { ok: false; resourceName: string; error: string };

async function loadContext(grant: AccessGrantRecord, fetchImpl: Fetch): Promise<Context> {
  const resource = await ResourceModel.findOne({
    _id: grant.resourceId,
    organizationId: grant.organizationId,
  }).lean();
  const resourceName = resource?.name ?? 'this resource';
  if (!resource?.direct) {
    return {
      ok: false,
      resourceName,
      error: 'The resource is no longer configured for GitHub access.',
    };
  }
  const credential = await getCurrentSecret(grant.organizationId, grant.resourceId);
  if (!credential)
    return { ok: false, resourceName, error: 'No GitHub token is stored for this resource.' };
  return {
    ok: true,
    resourceName,
    target: { owner: resource.direct.owner, repo: resource.direct.repo },
    client: createGithubClient({ fetchImpl, token: credential.secret }),
  };
}

async function setSync(grant: AccessGrantRecord, fields: Record<string, unknown>, status?: string) {
  await AccessGrantModel.updateOne(
    { _id: grant._id },
    {
      ...(status ? { status } : {}),
      ...Object.fromEntries(Object.entries(fields).map(([key, value]) => [`sync.${key}`, value])),
    },
  );
}

async function failProvisioning(grant: AccessGrantRecord, message: string, resourceName: string) {
  await AccessGrantModel.updateOne(
    { _id: grant._id },
    { status: 'failed', isLive: false, $unset: { sync: '' } },
  );
  await recordAudit({
    organizationId: grant.organizationId,
    action: 'grant.provisioning_failed',
    targetType: 'grant',
    targetId: grant._id,
    metadata: { resource: resourceName, error: message },
  });
  await notify({
    organizationId: grant.organizationId,
    userIds: [grant.userId, ...(await adminIds(grant.organizationId))],
    type: 'provisioning_failed',
    title: `Could not give access to ${resourceName}`,
    body: message,
    link: 'my-access',
  });
}

/** One provisioning step: invite, wait for acceptance, then mark active. */
async function provisionStep(grant: AccessGrantRecord, fetchImpl: Fetch, now: Date) {
  const sync = grant.sync!;
  const context = await loadContext(grant, fetchImpl);
  if (!context.ok) return failProvisioning(grant, context.error, context.resourceName);
  const { resourceName, target, client } = context;
  const username = grant.externalUser!;

  const state = await client.stateOf(target, username);

  if (state === 'collaborator') {
    await AccessGrantModel.updateOne(
      { _id: grant._id, status: 'provisioning' },
      { status: 'active', $unset: { sync: '' } },
    );
    await recordAudit({
      organizationId: grant.organizationId,
      action: 'grant.activated',
      targetType: 'grant',
      targetId: grant._id,
      metadata: { resource: resourceName, githubUser: username },
    });
    await notify({
      organizationId: grant.organizationId,
      userIds: [grant.userId],
      type: 'access_active',
      title: `You now have access to ${resourceName}`,
      body: `GitHub confirmed @${username} is a collaborator.`,
      link: 'my-access',
    });
    return;
  }

  if (state === 'invited')
    return setSync(grant, {
      nextAttemptAt: after(now, POLL_SECONDS),
      attempts: 0,
    });

  const permission = grant.permissionLevel === 'push' ? 'push' : 'pull';
  const result = state === 'none' ? await client.invite(target, username, permission) : null;

  if (result?.kind === 'invited') {
    await recordAudit({
      organizationId: grant.organizationId,
      action: 'grant.invitation_sent',
      targetType: 'grant',
      targetId: grant._id,
      metadata: { resource: resourceName, githubUser: username },
    });
    await notify({
      organizationId: grant.organizationId,
      userIds: [grant.userId],
      type: 'access_active',
      title: `Accept your GitHub invitation for ${resourceName}`,
      body: `GitHub invited @${username}. Access starts when you accept it.`,
      link: 'my-access',
    });
    return setSync(grant, {
      invitationId: result.invitationId,
      nextAttemptAt: after(now, POLL_SECONDS),
      attempts: 0,
    });
  }
  if (result?.kind === 'already_collaborator')
    return setSync(grant, { nextAttemptAt: now, attempts: 0 });

  const failure =
    result?.kind === 'failed'
      ? result
      : { retryable: true, message: 'Could not confirm the state with GitHub.' };
  const attempts = sync.attempts + 1;
  if (!failure.retryable || attempts >= MAX_PROVISION_ATTEMPTS)
    return failProvisioning(grant, failure.message, resourceName);
  await setSync(grant, {
    attempts,
    lastError: failure.message,
    nextAttemptAt: after(now, backoffSeconds(attempts)),
  });
}

async function finishRevocation(grant: AccessGrantRecord, resourceName: string) {
  const reason = grant.sync?.endReason ?? 'revoked';
  const status = reason === 'expired' ? 'expired' : 'revoked';
  await AccessGrantModel.updateOne(
    { _id: grant._id, status: 'revocation_pending' },
    {
      status,
      isLive: false,
      ...(status === 'revoked' ? { revokedAt: new Date() } : {}),
      $unset: { sync: '' },
    },
  );
  await revokeKeysForGrant(grant._id, grant.revokedBy ?? grant.userId);
  await recordAudit({
    organizationId: grant.organizationId,
    action: reason === 'expired' ? 'grant.expired' : 'grant.revocation_confirmed',
    targetType: 'grant',
    targetId: grant._id,
    metadata: { resource: resourceName, githubUser: grant.externalUser, reason },
  });
  await notify({
    organizationId: grant.organizationId,
    userIds: [grant.userId],
    type: reason === 'expired' ? 'access_expired' : 'access_revoked',
    title:
      reason === 'expired'
        ? `Your access to ${resourceName} ended`
        : `Your access to ${resourceName} was removed`,
    body: `GitHub confirmed @${grant.externalUser} no longer has access.`,
    link: 'my-access',
  });
}

/** One removal step. The grant is only closed after GitHub confirms the person is gone. */
async function revokeStep(grant: AccessGrantRecord, fetchImpl: Fetch, now: Date) {
  const sync = grant.sync!;
  const context = await loadContext(grant, fetchImpl);
  if (!context.ok)
    return markStalled(grant, context.error, context.resourceName, sync.attempts + 1, now);
  const { resourceName, target, client } = context;
  const username = grant.externalUser!;

  let failure: string | null = null;
  const state = await client.stateOf(target, username);
  if (state === 'none') return finishRevocation(grant, resourceName);
  if (state === 'unknown') failure = 'Could not check the current state with GitHub.';
  else if (state === 'invited') {
    if (sync.invitationId) {
      const cancelled = await client.cancelInvitation(target, sync.invitationId);
      if (cancelled.kind === 'failed') failure = cancelled.message;
    } else failure = 'A pending invitation exists but its id is unknown.';
  } else {
    const removed = await client.removeCollaborator(target, username);
    if (removed.kind === 'failed') failure = removed.message;
  }

  // Re-check: success is only reported when GitHub itself shows the person is gone.
  if (!failure) {
    const confirmed = await client.stateOf(target, username);
    if (confirmed === 'none') return finishRevocation(grant, resourceName);
    failure = 'GitHub still shows access after removal. Will check again.';
  }
  return markStalled(grant, failure, resourceName, sync.attempts + 1, now);
}

async function markStalled(
  grant: AccessGrantRecord,
  message: string,
  resourceName: string,
  attempts: number,
  now: Date,
) {
  const justStalled = attempts >= STALL_AFTER_ATTEMPTS && !grant.sync?.stalled;
  await setSync(grant, {
    attempts,
    lastError: message,
    nextAttemptAt: after(now, backoffSeconds(attempts)),
    ...(attempts >= STALL_AFTER_ATTEMPTS ? { stalled: true } : {}),
  });
  if (justStalled) {
    await recordAudit({
      organizationId: grant.organizationId,
      action: 'grant.revocation_stalled',
      targetType: 'grant',
      targetId: grant._id,
      metadata: { resource: resourceName, githubUser: grant.externalUser, error: message },
    });
    await notify({
      organizationId: grant.organizationId,
      userIds: await adminIds(grant.organizationId),
      type: 'revocation_stalled',
      title: `Could not remove @${grant.externalUser} from ${resourceName}`,
      body: `${message} Remove them in GitHub by hand if this continues.`,
      link: 'active-access',
    });
  }
}

/**
 * Handles one due grant. The caller has already claimed it with a lease.
 * Unexpected errors are caught here so one bad grant never stops the others.
 */
export async function processDirectGrant(
  grant: AccessGrantRecord,
  fetchImpl: Fetch,
  now: Date,
): Promise<void> {
  try {
    if (grant.status === 'provisioning') await provisionStep(grant, fetchImpl, now);
    else if (grant.status === 'revocation_pending') await revokeStep(grant, fetchImpl, now);
  } catch (error) {
    logger.error({ err: error, grantId: grant._id.toString() }, 'Direct access step failed');
    await setSync(grant, {
      attempts: (grant.sync?.attempts ?? 0) + 1,
      lastError: 'Internal error while syncing with GitHub.',
      nextAttemptAt: after(now, backoffSeconds((grant.sync?.attempts ?? 0) + 1)),
    });
  }
}
