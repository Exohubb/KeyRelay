/**
 * One pass of background work. Every step is a conditional update or a lease-protected claim, so
 * running a pass twice, or two workers at once, never expires, notifies or provisions anything twice.
 *
 * 1. Local grants (vault, gateway) whose time ran out are marked expired and their keys disabled.
 * 2. Provider-side grants whose time ran out start removal. They are only closed once GitHub confirms.
 * 3. People are warned shortly before their access ends.
 * 4. Provider-side steps that are due (invite, check acceptance, remove, retry after failure) run.
 *
 * Access is also denied at check time from `expiresAt`, so correctness never depends on this running on time.
 */
import type { Types } from 'mongoose';
import { logger } from '../shared/logger.js';
import { recordAudit } from '../modules/audit/audit.service.js';
import { AccessGrantModel } from '../modules/grants/accessGrant.model.js';
import {
  SYNC_LEASE_SECONDS,
  beginProviderRevocation,
  processDirectGrant,
  type Fetch,
} from '../modules/grants/directAccess.js';
import { revokeKeysForGrant } from '../modules/gateway/virtualKeys.service.js';
import { notify } from '../modules/notifications/notifications.service.js';
import { ResourceModel } from '../modules/resources/resource.model.js';

const BATCH = 100;
const WARN_BEFORE_MS = 24 * 3_600_000;

export interface CycleSummary {
  expiredLocal: number;
  startedRemoval: number;
  warned: number;
  processedDirect: number;
}

async function resourceNames(ids: Types.ObjectId[]) {
  const resources = await ResourceModel.find({ _id: { $in: ids } })
    .select('name')
    .lean();
  return new Map(resources.map((r) => [r._id.toString(), r.name]));
}

async function expireLocalGrants(now: Date): Promise<number> {
  const due = await AccessGrantModel.find({
    mechanism: { $ne: 'direct' },
    status: { $in: ['approved', 'provisioning', 'active'] },
    expiresAt: { $lte: now },
  })
    .limit(BATCH)
    .lean();
  const names = await resourceNames(due.map((g) => g.resourceId));

  let expired = 0;
  for (const grant of due) {
    const closed = await AccessGrantModel.findOneAndUpdate(
      {
        _id: grant._id,
        status: { $in: ['approved', 'provisioning', 'active'] },
        expiresAt: { $lte: now },
      },
      { status: 'expired', isLive: false },
    );
    if (!closed) continue;
    expired += 1;
    await revokeKeysForGrant(grant._id, grant.userId);
    const name = names.get(grant.resourceId.toString()) ?? 'a resource';
    await recordAudit({
      organizationId: grant.organizationId,
      action: 'grant.expired',
      targetType: 'grant',
      targetId: grant._id,
      metadata: { resource: name, userId: grant.userId.toString() },
    });
    await notify({
      organizationId: grant.organizationId,
      userIds: [grant.userId],
      type: 'access_expired',
      title: `Your access to ${name} ended`,
      body: 'Request a new one if you still need it.',
      link: 'resources',
    });
  }
  return expired;
}

async function startDirectRemoval(now: Date): Promise<number> {
  const due = await AccessGrantModel.find({
    mechanism: 'direct',
    status: { $in: ['provisioning', 'active'] },
    expiresAt: { $lte: now },
  })
    .limit(BATCH)
    .lean();
  let started = 0;
  for (const grant of due) {
    if (await beginProviderRevocation(grant._id, 'expired', now)) started += 1;
  }
  return started;
}

async function warnAboutExpiry(now: Date): Promise<number> {
  const soon = await AccessGrantModel.find({
    status: 'active',
    expiresAt: { $gt: now, $lte: new Date(now.getTime() + WARN_BEFORE_MS) },
    notifiedExpiringAt: { $exists: false },
  })
    .limit(BATCH)
    .lean();
  const names = await resourceNames(soon.map((g) => g.resourceId));

  let warned = 0;
  for (const grant of soon) {
    const marked = await AccessGrantModel.findOneAndUpdate(
      { _id: grant._id, notifiedExpiringAt: { $exists: false } },
      { notifiedExpiringAt: now },
    );
    if (!marked) continue;
    warned += 1;
    await notify({
      organizationId: grant.organizationId,
      userIds: [grant.userId],
      type: 'access_expiring',
      title: `Your access to ${names.get(grant.resourceId.toString()) ?? 'a resource'} ends soon`,
      body: 'Request a renewal now if you still need it.',
      link: 'my-access',
    });
  }
  return warned;
}

/** Claims due provider-side grants one at a time with a short lease, then handles them. */
async function processDueDirectGrants(fetchImpl: Fetch, now: Date): Promise<number> {
  let processed = 0;
  for (let i = 0; i < BATCH; i += 1) {
    const claimed = await AccessGrantModel.findOneAndUpdate(
      {
        mechanism: 'direct',
        status: { $in: ['provisioning', 'revocation_pending'] },
        'sync.nextAttemptAt': { $lte: now },
      },
      { 'sync.nextAttemptAt': new Date(now.getTime() + SYNC_LEASE_SECONDS * 1000) },
      { returnDocument: 'after', sort: { 'sync.nextAttemptAt': 1 } },
    );
    if (!claimed) break;
    await processDirectGrant(claimed, fetchImpl, now);
    processed += 1;
  }
  return processed;
}

export async function runWorkerCycle(
  deps: { fetchImpl: Fetch },
  now = new Date(),
): Promise<CycleSummary> {
  const summary: CycleSummary = {
    expiredLocal: await expireLocalGrants(now),
    startedRemoval: await startDirectRemoval(now),
    warned: await warnAboutExpiry(now),
    processedDirect: 0,
  };
  summary.processedDirect = await processDueDirectGrants(deps.fetchImpl, now);
  if (Object.values(summary).some((count) => count > 0))
    logger.info(summary, 'Worker cycle finished');
  return summary;
}
