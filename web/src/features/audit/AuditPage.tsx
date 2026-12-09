/**
 * Audit log for admins: a searchable, read-only history of who did what, including automatic actions.
 */
import { Search } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { SelectInput, TextInput } from '@/components/ui/Field';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/StateViews';
import { useWorkspace } from '@/features/workspaces/useWorkspace';
import { formatDateTime } from '@/lib/format';
import { AUDIT_PAGE_SIZE, useAuditLog, type AuditEvent, type AuditFilters } from './auditApi';

const AREAS = [
  { value: '', label: 'All activity' },
  { value: 'request.', label: 'Requests' },
  { value: 'grant.', label: 'Access' },
  { value: 'credential.', label: 'Credentials' },
  { value: 'virtual_key.', label: 'API keys' },
  { value: 'member.', label: 'People' },
  { value: 'invitation.', label: 'Invitations' },
  { value: 'resource.', label: 'Resources' },
  { value: 'department.', label: 'Departments' },
];

/** A short, readable detail line from the event's recorded metadata. */
function describe(event: AuditEvent): string {
  const meta = event.metadata;
  const parts = [
    meta.resource,
    meta.name,
    meta.email,
    meta.githubUser && `@${meta.githubUser}`,
    meta.reason,
    meta.result,
    meta.via && `via ${meta.via}`,
    meta.version && `v${meta.version}`,
  ].filter((part): part is string | number => typeof part === 'string' || typeof part === 'number');
  return parts.join(' · ');
}

export function AuditPage() {
  const workspace = useWorkspace();
  const orgId = workspace?.organizationId ?? '';
  const [filters, setFilters] = useState<AuditFilters>({ page: 1, search: '', area: '' });
  const { data, error, isPending, isPlaceholderData, refetch } = useAuditLog(orgId, filters);
  if (!workspace) return null;

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Audit log</h1>
        <p className="text-ink-muted">
          Every sensitive action in this workspace. Entries cannot be edited or deleted.
        </p>
      </header>

      <section aria-label="Audit events" className="rounded-panel border border-border bg-surface">
        <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <TextInput
              type="search"
              aria-label="Search audit log"
              placeholder="Search by person, resource or action"
              className="pl-8"
              value={filters.search}
              onChange={(event) => setFilters({ ...filters, search: event.target.value, page: 1 })}
            />
          </div>
          <SelectInput
            aria-label="Filter by area"
            className="sm:w-44"
            value={filters.area}
            onChange={(event) => setFilters({ ...filters, area: event.target.value, page: 1 })}
          >
            {AREAS.map((area) => (
              <option key={area.value} value={area.value}>
                {area.label}
              </option>
            ))}
          </SelectInput>
        </div>

        {isPending ? (
          <TableSkeleton rows={6} />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : data.items.length === 0 ? (
          <EmptyState title="No matching events" description="Try a different search or area." />
        ) : (
          <div className={isPlaceholderData ? 'opacity-60 transition-opacity' : ''}>
            <ul>
              {data.items.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-border px-4 py-2.5 last:border-0"
                >
                  <code className="font-mono text-[13px]">{event.action}</code>
                  <span className="min-w-0 flex-1 basis-48 truncate text-ink-muted">
                    {describe(event)}
                  </span>
                  <span className="text-[13px]">{event.actor.name}</span>
                  <time className="text-[13px] text-ink-muted" dateTime={event.createdAt}>
                    {formatDateTime(event.createdAt)}
                  </time>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-border px-4 py-2 text-[13px] text-ink-muted">
              <span>
                {total} {total === 1 ? 'event' : 'events'}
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
    </div>
  );
}
