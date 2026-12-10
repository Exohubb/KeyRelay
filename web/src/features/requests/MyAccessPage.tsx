/**
 * "My access": the person's grants (active, expired, revoked) and the status of their requests.
 */
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/StateViews';
import { GrantStatusBadge, RequestStatusBadge } from '@/components/ui/StatusBadges';
import { useMyGrants, type Grant } from '@/features/grants/grantsApi';
import { useWorkspace } from '@/features/workspaces/useWorkspace';
import { formatDate, formatDuration, formatRelative } from '@/lib/format';
import { ApiKeyDialog } from '@/features/gateway/ApiKeyDialog';
import { RevealCredentialDialog } from '@/features/vault/RevealCredentialDialog';
import { MyRequestDialog } from './MyRequestDialog';
import { RequestAccessDialog, type RequestTarget } from './RequestAccessDialog';
import { useMyRequests, type AccessRequest } from './requestsApi';

/** Says when access ends in words that match its state: access that has not started has not ended. */
export function grantTiming(grant: Grant): string {
  switch (grant.status) {
    case 'active':
      return `ends ${formatRelative(grant.expiresAt)} (${formatDate(grant.expiresAt)})`;
    case 'revoked':
      return `revoked ${grant.revokedAt ? formatDate(grant.revokedAt) : ''}`;
    case 'approved':
    case 'provisioning':
      return `until ${formatDate(grant.expiresAt)}`;
    case 'revocation_pending':
      return 'being removed';
    case 'failed':
      return 'could not be set up';
    default:
      return `ended ${formatDate(grant.expiresAt)}`;
  }
}
export function MyAccessPage() {
  const workspace = useWorkspace();
  const orgId = workspace?.organizationId ?? '';
  const grants = useMyGrants(orgId);
  const requests = useMyRequests(orgId);
  const [selected, setSelected] = useState<AccessRequest | null>(null);
  const [renewTarget, setRenewTarget] = useState<RequestTarget | null>(null);
  const [keyGrant, setKeyGrant] = useState<Grant | null>(null);
  const [revealGrant, setRevealGrant] = useState<Grant | null>(null);
  if (!workspace) return null;

  const openRequestResourceIds = new Set(
    (requests.data ?? [])
      .filter((r) => r.status === 'pending' || r.status === 'needs_info')
      .map((r) => r.resource.id),
  );
  const renew = (grant: Grant) =>
    setRenewTarget({
      kind: 'renewal',
      grantId: grant.id,
      resourceName: grant.resource.name,
      permissionLevel: grant.permissionLevel,
      maxDurationHours: grant.resource.maxDurationHours,
    });

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">My access</h1>
        <p className="text-ink-muted">Your access to resources and the requests behind it.</p>
      </header>

      <section
        aria-labelledby="grants-heading"
        className="rounded-panel border border-border bg-surface"
      >
        <h2 id="grants-heading" className="border-b border-border px-4 py-3 font-medium">
          Access
        </h2>
        {grants.isPending ? (
          <TableSkeleton rows={2} />
        ) : grants.error ? (
          <ErrorState error={grants.error} onRetry={() => void grants.refetch()} />
        ) : grants.data.length === 0 ? (
          <EmptyState
            title="No access yet"
            description="Request access from the Resources page. Approved access appears here."
          />
        ) : (
          <ul>
            {grants.data.map((grant) => (
              <li
                key={grant.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-3 last:border-0"
              >
                <div className="min-w-0 flex-1 basis-48">
                  <div className="font-medium">{grant.resource.name}</div>
                  <div className="text-[13px] text-ink-muted">
                    {grant.permissionLevel} · {grantTiming(grant)}
                  </div>
                  {grant.status === 'provisioning' && grant.mechanism === 'direct' && (
                    <div className="text-[13px] text-ink-muted">
                      GitHub invited @{grant.externalUser}. Accept the invitation for{' '}
                      {grant.resource.githubRepo} to start.
                    </div>
                  )}
                  {grant.status === 'revocation_pending' && (
                    <div className="text-[13px] text-warning">
                      Being removed from GitHub. This is confirmed when GitHub shows the account is
                      gone.
                    </div>
                  )}
                  {grant.status === 'failed' && (
                    <div className="text-[13px] text-danger">
                      Could not set this up with GitHub. You can request it again.
                    </div>
                  )}
                  {grant.status === 'revoked' && grant.revocationReason && (
                    <div className="text-[13px] text-ink-muted">
                      Reason: {grant.revocationReason}
                    </div>
                  )}
                </div>
                <GrantStatusBadge status={grant.status} />
                {grant.status === 'active' && grant.mechanism === 'gateway' && (
                  <Button size="sm" variant="primary" onClick={() => setKeyGrant(grant)}>
                    API key
                  </Button>
                )}
                {grant.status === 'active' && grant.mechanism === 'vault' && (
                  <Button size="sm" variant="primary" onClick={() => setRevealGrant(grant)}>
                    View credential
                  </Button>
                )}
                {grant.status === 'active' &&
                  (openRequestResourceIds.has(grant.resource.id) ? (
                    <span className="text-[13px] text-ink-muted">Renewal pending</span>
                  ) : (
                    <Button size="sm" onClick={() => renew(grant)}>
                      Renew
                    </Button>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="requests-heading"
        className="rounded-panel border border-border bg-surface"
      >
        <h2 id="requests-heading" className="border-b border-border px-4 py-3 font-medium">
          Requests
        </h2>
        {requests.isPending ? (
          <TableSkeleton rows={3} />
        ) : requests.error ? (
          <ErrorState error={requests.error} onRetry={() => void requests.refetch()} />
        ) : requests.data.length === 0 ? (
          <EmptyState
            title="No requests yet"
            description="Requests you send are listed here with their status."
          />
        ) : (
          <ul>
            {requests.data.map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-3 last:border-0"
              >
                <div className="min-w-0 flex-1 basis-48">
                  <div className="font-medium">
                    {request.resource.name}
                    {request.type === 'renewal' && (
                      <span className="font-normal text-ink-muted"> · renewal</span>
                    )}
                  </div>
                  <div className="text-[13px] text-ink-muted">
                    {request.permissionLevel} for {formatDuration(request.durationHours)} · sent{' '}
                    {formatDate(request.createdAt)}
                  </div>
                </div>
                <RequestStatusBadge status={request.status} />
                <Button
                  size="sm"
                  variant={request.status === 'needs_info' ? 'primary' : 'secondary'}
                  onClick={() => setSelected(request)}
                >
                  {request.status === 'needs_info' ? 'Reply' : 'View'}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ApiKeyDialog orgId={orgId} grant={keyGrant} onClose={() => setKeyGrant(null)} />
      <RevealCredentialDialog
        orgId={orgId}
        resource={
          revealGrant ? { id: revealGrant.resource.id, name: revealGrant.resource.name } : null
        }
        onClose={() => setRevealGrant(null)}
      />
      <MyRequestDialog orgId={orgId} request={selected} onClose={() => setSelected(null)} />
      <RequestAccessDialog
        orgId={orgId}
        target={renewTarget}
        onClose={() => setRenewTarget(null)}
      />
    </div>
  );
}
