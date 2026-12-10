/**
 * Resource catalog: browse what the workspace offers, see your own access state per resource,
 * request or renew access. Admins also add, edit and archive resources.
 */
import {
  Archive,
  ArchiveRestore,
  KeyRound,
  Pencil,
  Plus,
  Search,
  TriangleAlert,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SelectInput, TextInput } from '@/components/ui/Field';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/StateViews';
import { GrantStatusBadge, RequestStatusBadge } from '@/components/ui/StatusBadges';
import { RequestAccessDialog, type RequestTarget } from '@/features/requests/RequestAccessDialog';
import { CredentialDialog } from '@/features/vault/CredentialDialog';
import { useCan, useWorkspace } from '@/features/workspaces/useWorkspace';
import { errorMessage } from '@/lib/formErrors';
import { formatDuration, formatRelative } from '@/lib/format';
import { ResourceDialog } from './ResourceDialog';
import {
  CATEGORY_LABELS,
  MECHANISM_LABELS,
  RESOURCE_PAGE_SIZE,
  useResourceMutations,
  useResources,
  type Resource,
  type ResourceCategory,
  type ResourceFilters,
} from './resourcesApi';

function AccessCell({
  resource,
  onRequest,
  onRenew,
}: {
  resource: Resource;
  onRequest: () => void;
  onRenew: () => void;
}) {
  const { myAccess, myOpenRequest } = resource;
  if (!resource.ready && !myAccess && !myOpenRequest) {
    return <span className="text-[13px] text-ink-muted">Not available yet</span>;
  }
  if (myOpenRequest) {
    return (
      <div className="flex flex-col items-start gap-1">
        <RequestStatusBadge status={myOpenRequest.status} />
        <span className="text-xs text-ink-muted">
          {myOpenRequest.type === 'renewal' ? 'Renewal request' : 'Access request'}
        </span>
      </div>
    );
  }
  if (myAccess?.status === 'active') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-col items-start gap-1">
          <GrantStatusBadge status="active" />
          <span className="text-xs text-ink-muted">Ends {formatRelative(myAccess.expiresAt)}</span>
        </div>
        <Button size="sm" onClick={onRenew}>
          Renew
        </Button>
      </div>
    );
  }
  return (
    <Button size="sm" variant="primary" onClick={onRequest}>
      Request access
    </Button>
  );
}

export function ResourcesPage() {
  const workspace = useWorkspace();
  const canManage = useCan('resources:manage');
  const canRequest = useCan('requests:create');
  const [filters, setFilters] = useState<ResourceFilters>({
    page: 1,
    search: '',
    category: '',
    status: 'active',
  });
  const [requestTarget, setRequestTarget] = useState<RequestTarget | null>(null);
  const [editing, setEditing] = useState<Resource | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [credentialFor, setCredentialFor] = useState<Resource | null>(null);
  const orgId = workspace?.organizationId ?? '';
  const { data, error, isPending, isPlaceholderData, refetch } = useResources(orgId, filters);
  const { update } = useResourceMutations(orgId);
  if (!workspace) return null;

  const openForm = (resource: Resource | null) => {
    setEditing(resource);
    setFormOpen(true);
  };
  const setArchived = (resource: Resource, archived: boolean) =>
    update.mutate(
      { id: resource.id, status: archived ? 'archived' : 'active' },
      {
        onSuccess: () =>
          toast.success(archived ? `${resource.name} archived` : `${resource.name} restored`),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / RESOURCE_PAGE_SIZE));
  const filtered = Boolean(filters.search || filters.category);
  const viewingArchived = filters.status === 'archived';

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Resources</h1>
          <p className="text-ink-muted">
            What {workspace.name} offers, and the access you can request.
          </p>
        </div>
        {canManage && (
          <Button variant="primary" onClick={() => openForm(null)}>
            <Plus className="size-4" aria-hidden /> Add resource
          </Button>
        )}
      </header>

      <section
        aria-label="Resource catalog"
        className="rounded-panel border border-border bg-surface"
      >
        <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-faint"
              aria-hidden
            />
            <TextInput
              type="search"
              aria-label="Search resources"
              placeholder="Search resources"
              className="pl-8"
              value={filters.search}
              onChange={(event) => setFilters({ ...filters, search: event.target.value, page: 1 })}
            />
          </div>
          <SelectInput
            aria-label="Filter by category"
            className="sm:w-48"
            value={filters.category}
            onChange={(event) =>
              setFilters({
                ...filters,
                category: event.target.value as ResourceCategory | '',
                page: 1,
              })
            }
          >
            <option value="">All categories</option>
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectInput>
          {canManage && (
            <SelectInput
              aria-label="Show"
              className="sm:w-36"
              value={filters.status}
              onChange={(event) =>
                setFilters({
                  ...filters,
                  status: event.target.value as 'active' | 'archived',
                  page: 1,
                })
              }
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </SelectInput>
          )}
        </div>

        {isPending ? (
          <TableSkeleton />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : data.items.length === 0 ? (
          <EmptyState
            title={
              filtered
                ? 'No resources match these filters'
                : viewingArchived
                  ? 'No archived resources'
                  : 'No resources yet'
            }
            description={
              filtered
                ? 'Try a different search or category.'
                : canManage
                  ? 'Add the first resource so people can request access to it.'
                  : 'Nothing has been shared with you yet. An admin adds resources to the catalog.'
            }
            action={
              filtered ? (
                <Button
                  onClick={() => setFilters({ ...filters, search: '', category: '', page: 1 })}
                >
                  Clear filters
                </Button>
              ) : canManage && !viewingArchived ? (
                <Button variant="primary" onClick={() => openForm(null)}>
                  Add a resource
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className={isPlaceholderData ? 'opacity-60 transition-opacity' : ''}>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-border text-xs text-ink-muted">
                    <th scope="col" className="px-4 py-2 font-medium">
                      Resource
                    </th>
                    <th scope="col" className="hidden px-4 py-2 font-medium lg:table-cell">
                      Delivery
                    </th>
                    <th scope="col" className="hidden px-4 py-2 font-medium md:table-cell">
                      Policy
                    </th>
                    {(viewingArchived || canRequest) && (
                      <th scope="col" className="px-4 py-2 font-medium">
                        {viewingArchived ? 'Status' : 'Your access'}
                      </th>
                    )}
                    {canManage && (
                      <th scope="col" className="w-28 px-4 py-2">
                        <span className="sr-only">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((resource) => (
                    <tr
                      key={resource.id}
                      className="border-b border-border align-top last:border-0"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium">{resource.name}</div>
                        <div className="text-[13px] text-ink-muted">
                          {CATEGORY_LABELS[resource.category]}
                          {resource.provider ? ` · ${resource.provider}` : ''}
                        </div>
                        {canManage && !resource.ready && (
                          <p className="mt-1 flex items-center gap-1.5 text-[13px] text-warning">
                            <TriangleAlert className="size-3.5" aria-hidden /> Add a credential
                            before people can request this.
                          </p>
                        )}
                        {canManage && resource.credentialRejectedAt && (
                          <p className="mt-1 flex items-center gap-1.5 text-[13px] text-danger">
                            <TriangleAlert className="size-3.5" aria-hidden /> The provider rejected
                            the stored credential.
                          </p>
                        )}
                        {resource.description && (
                          <p className="mt-1 max-w-md text-[13px] text-ink-muted">
                            {resource.description}
                          </p>
                        )}
                      </td>
                      <td className="hidden px-4 py-3 lg:table-cell">
                        <Badge>{MECHANISM_LABELS[resource.mechanism]}</Badge>
                      </td>
                      <td className="hidden px-4 py-3 text-[13px] text-ink-muted md:table-cell">
                        <div>Levels: {resource.permissionLevels.join(', ')}</div>
                        <div>Up to {formatDuration(resource.maxDurationHours)}</div>
                        <div>
                          {resource.requiresApproval ? 'Needs approval' : 'No approval needed'}
                        </div>
                      </td>
                      {(viewingArchived || canRequest) && (
                        <td className="px-4 py-3">
                          {viewingArchived ? (
                            <Badge>Archived</Badge>
                          ) : (
                            <AccessCell
                              resource={resource}
                              onRequest={() =>
                                setRequestTarget({
                                  kind: 'new',
                                  resourceId: resource.id,
                                  resourceName: resource.name,
                                  permissionLevels: resource.permissionLevels,
                                  maxDurationHours: resource.maxDurationHours,
                                  requiresApproval: resource.requiresApproval,
                                  githubRepo: resource.direct
                                    ? `${resource.direct.owner}/${resource.direct.repo}`
                                    : undefined,
                                })
                              }
                              onRenew={() =>
                                resource.myAccess &&
                                setRequestTarget({
                                  kind: 'renewal',
                                  grantId: resource.myAccess.grantId,
                                  resourceName: resource.name,
                                  permissionLevel: resource.myAccess.permissionLevel,
                                  maxDurationHours: resource.maxDurationHours,
                                })
                              }
                            />
                          )}
                        </td>
                      )}
                      {canManage && (
                        <td className="px-2 py-2.5">
                          <div className="flex justify-end gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Manage credential for ${resource.name}`}
                              onClick={() => setCredentialFor(resource)}
                            >
                              <KeyRound className="size-4" aria-hidden />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Edit ${resource.name}`}
                              onClick={() => openForm(resource)}
                            >
                              <Pencil className="size-4" aria-hidden />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`${viewingArchived ? 'Restore' : 'Archive'} ${resource.name}`}
                              onClick={() => setArchived(resource, !viewingArchived)}
                            >
                              {viewingArchived ? (
                                <ArchiveRestore className="size-4" aria-hidden />
                              ) : (
                                <Archive className="size-4" aria-hidden />
                              )}
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-border px-4 py-2 text-[13px] text-ink-muted">
              <span>
                {total} {total === 1 ? 'resource' : 'resources'}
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

      <CredentialDialog
        orgId={orgId}
        resource={credentialFor}
        onClose={() => setCredentialFor(null)}
      />
      <RequestAccessDialog
        orgId={orgId}
        target={requestTarget}
        onClose={() => setRequestTarget(null)}
      />
      {formOpen && (
        <ResourceDialog
          key={editing?.id ?? 'new'}
          orgId={orgId}
          open={formOpen}
          onOpenChange={setFormOpen}
          resource={editing}
        />
      )}
    </div>
  );
}
