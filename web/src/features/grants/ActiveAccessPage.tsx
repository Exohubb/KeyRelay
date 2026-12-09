/**
 * Active access for admins and managers: who has access to what, with search, status filter
 * and revocation. Managers see their team only.
 */
import { Search } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, SelectInput, TextArea, TextInput } from '@/components/ui/Field';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/StateViews';
import { GrantStatusBadge } from '@/components/ui/StatusBadges';
import { useWorkspace } from '@/features/workspaces/useWorkspace';
import { errorMessage } from '@/lib/formErrors';
import { formatDate, formatRelative } from '@/lib/format';
import {
  GRANT_PAGE_SIZE,
  useAllGrants,
  useRevokeGrant,
  type Grant,
  type GrantStatusFilter,
} from './grantsApi';

function RevokeDialog({
  orgId,
  grant,
  onClose,
}: {
  orgId: string;
  grant: Grant | null;
  onClose: () => void;
}) {
  const revoke = useRevokeGrant(orgId);
  const [reason, setReason] = useState('');

  const confirm = () => {
    if (!grant) return;
    revoke.mutate(
      { id: grant.id, reason: reason.trim() || undefined },
      {
        onSuccess: () => {
          toast.success(`Revoked ${grant.user.name}'s access to ${grant.resource.name}`);
          setReason('');
          onClose();
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <Dialog
      open={grant !== null}
      onOpenChange={(open) => !open && onClose()}
      title={grant ? `Revoke access to ${grant.resource.name}?` : 'Revoke access'}
      description={grant ? `${grant.user.name} loses access immediately.` : undefined}
    >
      <div className="flex flex-col gap-4">
        {grant?.mechanism === 'vault' && (
          <p className="rounded-control bg-warning-soft px-3 py-2 text-warning">
            Revoking stops them from retrieving this credential in KeyRelay. It does not change a
            credential they already copied. If they saw the secret, rotate it at the provider.
          </p>
        )}
        <Field label="Reason (optional)" hint="Recorded in the audit log and shown to the person.">
          <TextArea value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="danger" loading={revoke.isPending} onClick={confirm}>
            Revoke access
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function ActiveAccessPage() {
  const workspace = useWorkspace();
  const orgId = workspace?.organizationId ?? '';
  const [filters, setFilters] = useState({
    page: 1,
    search: '',
    status: 'current' as GrantStatusFilter,
  });
  const [revoking, setRevoking] = useState<Grant | null>(null);
  const { data, error, isPending, isPlaceholderData, refetch } = useAllGrants(orgId, filters, true);
  if (!workspace) return null;

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / GRANT_PAGE_SIZE));

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Active access</h1>
        <p className="text-ink-muted">
          {workspace.role === 'admin'
            ? 'Everyone with access to workspace resources.'
            : 'People in your departments and what they can use.'}
        </p>
      </header>

      <section aria-label="Access grants" className="rounded-panel border border-border bg-surface">
        <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <TextInput
              type="search"
              aria-label="Search access"
              placeholder="Search by person or resource"
              className="pl-8"
              value={filters.search}
              onChange={(event) => setFilters({ ...filters, search: event.target.value, page: 1 })}
            />
          </div>
          <SelectInput
            aria-label="Filter by status"
            className="sm:w-40"
            value={filters.status}
            onChange={(event) =>
              setFilters({ ...filters, status: event.target.value as GrantStatusFilter, page: 1 })
            }
          >
            <option value="current">Current</option>
            <option value="ending">Being removed</option>
            <option value="expired">Expired</option>
            <option value="revoked">Revoked</option>
            <option value="">All</option>
          </SelectInput>
        </div>

        {isPending ? (
          <TableSkeleton />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : data.items.length === 0 ? (
          <EmptyState
            title={
              filters.search || filters.status !== 'current'
                ? 'No access matches these filters'
                : 'No active access'
            }
            description="Approved requests create access that is listed here until it expires or is revoked."
          />
        ) : (
          <div className={isPlaceholderData ? 'opacity-60 transition-opacity' : ''}>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-border text-xs text-ink-muted">
                    <th scope="col" className="px-4 py-2 font-medium">
                      Person
                    </th>
                    <th scope="col" className="px-4 py-2 font-medium">
                      Resource
                    </th>
                    <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">
                      Status
                    </th>
                    <th scope="col" className="hidden px-4 py-2 font-medium md:table-cell">
                      Ends
                    </th>
                    <th scope="col" className="w-24 px-4 py-2">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((grant) => (
                    <tr key={grant.id} className="border-b border-border last:border-0">
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{grant.user.name}</div>
                        <div className="text-[13px] text-ink-muted">{grant.user.email}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div>{grant.resource.name}</div>
                        <div className="text-[13px] text-ink-muted">
                          {grant.permissionLevel}
                          {grant.externalUser ? ` · @${grant.externalUser}` : ''}
                        </div>
                        {grant.stalled && (
                          <div className="text-[13px] text-danger">
                            Could not remove yet{grant.syncError ? `: ${grant.syncError}` : ''}.
                            Remove them in GitHub if this continues.
                          </div>
                        )}
                      </td>
                      <td className="hidden px-4 py-2.5 sm:table-cell">
                        <GrantStatusBadge status={grant.status} />
                      </td>
                      <td className="hidden px-4 py-2.5 text-ink-muted md:table-cell">
                        {grant.status === 'revoked' && grant.revokedAt ? (
                          `Revoked ${formatDate(grant.revokedAt)}`
                        ) : (
                          <>
                            {formatRelative(grant.expiresAt)}
                            <span className="block text-[13px]">{formatDate(grant.expiresAt)}</span>
                          </>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {grant.status === 'active' && (
                          <Button
                            size="sm"
                            onClick={() => setRevoking(grant)}
                            aria-label={`Revoke ${grant.user.name}'s access to ${grant.resource.name}`}
                          >
                            Revoke
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-border px-4 py-2 text-[13px] text-ink-muted">
              <span>
                {total} {total === 1 ? 'grant' : 'grants'}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  disabled={filters.page <= 1}
                  onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
                >
                  Previous
                </Button>
                <span>
                  Page {filters.page} of {pageCount}
                </span>
                <Button
                  size="sm"
                  disabled={filters.page >= pageCount}
                  onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        )}
      </section>

      <RevokeDialog orgId={orgId} grant={revoking} onClose={() => setRevoking(null)} />
    </div>
  );
}
