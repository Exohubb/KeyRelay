/**
 * Approvals queue for admins and managers. Managers see only requests from the departments they manage.
 */
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/StateViews';
import { RequestStatusBadge } from '@/components/ui/StatusBadges';
import { useWorkspace } from '@/features/workspaces/useWorkspace';
import { cn } from '@/lib/cn';
import { formatDuration, formatRelative } from '@/lib/format';
import {
  REQUEST_PAGE_SIZE,
  useReviewRequests,
  type AccessRequest,
  type RequestFilter,
} from './requestsApi';
import { ReviewDialog } from './ReviewDialog';

const TABS: { value: RequestFilter; label: string }[] = [
  { value: 'open', label: 'Waiting' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
];

export function ApprovalsPage() {
  const workspace = useWorkspace();
  const orgId = workspace?.organizationId ?? '';
  const [status, setStatus] = useState<RequestFilter>('open');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AccessRequest | null>(null);
  const { data, error, isPending, isPlaceholderData, refetch } = useReviewRequests(
    orgId,
    status,
    page,
    true,
  );
  if (!workspace) return null;

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / REQUEST_PAGE_SIZE));

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Approvals</h1>
        <p className="text-ink-muted">
          {workspace.role === 'admin'
            ? 'Access requests from everyone in the workspace.'
            : 'Access requests from the departments you manage.'}
        </p>
      </header>

      <section
        aria-label="Access requests"
        className="rounded-panel border border-border bg-surface"
      >
        <div
          role="tablist"
          aria-label="Request status"
          className="flex gap-1 border-b border-border p-2"
        >
          {TABS.map((tab) => (
            <button
              key={tab.value}
              role="tab"
              type="button"
              aria-selected={status === tab.value}
              onClick={() => {
                setStatus(tab.value);
                setPage(1);
              }}
              className={cn(
                'rounded-control px-3 py-1.5 text-[13px] font-medium',
                status === tab.value ? 'bg-subtle text-ink' : 'text-ink-muted hover:text-ink',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {isPending ? (
          <TableSkeleton />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : data.items.length === 0 ? (
          <EmptyState
            title={status === 'open' ? 'Nothing is waiting for you' : 'No requests here'}
            description={
              status === 'open'
                ? 'New access requests from your team appear here for review.'
                : 'Requests with this status appear here.'
            }
          />
        ) : (
          <div className={isPlaceholderData ? 'opacity-60 transition-opacity' : ''}>
            <ul>
              {data.items.map((request) => (
                <li
                  key={request.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-3 last:border-0"
                >
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="font-medium">
                      {request.requester.name}{' '}
                      <span className="font-normal text-ink-muted">wants</span>{' '}
                      {request.resource.name}
                      {request.type === 'renewal' && (
                        <span className="font-normal text-ink-muted"> (renewal)</span>
                      )}
                    </div>
                    <div className="text-[13px] text-ink-muted">
                      {request.permissionLevel} for {formatDuration(request.durationHours)} ·{' '}
                      {formatRelative(request.createdAt)}
                    </div>
                    <p className="mt-0.5 line-clamp-1 max-w-xl text-[13px] text-ink-muted">
                      {request.reason}
                    </p>
                  </div>
                  <RequestStatusBadge status={request.status} />
                  <Button
                    size="sm"
                    variant={request.status === 'pending' ? 'primary' : 'secondary'}
                    onClick={() => setSelected(request)}
                  >
                    {request.status === 'pending' || request.status === 'needs_info'
                      ? 'Review'
                      : 'View'}
                  </Button>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-border px-4 py-2 text-[13px] text-ink-muted">
              <span>
                {total} {total === 1 ? 'request' : 'requests'}
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <span>
                  Page {page} of {pageCount}
                </span>
                <Button size="sm" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>
                  Next
                </Button>
              </div>
            </div>
          </div>
        )}
      </section>

      <ReviewDialog orgId={orgId} request={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
