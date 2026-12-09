/**
 * People page: searchable, filterable member table and the list of pending invitations.
 * Admins can change roles and departments inline and manage invitations.
 */
import { Plus, Search, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SelectInput, TextInput } from '@/components/ui/Field';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/StateViews';
import { useSession } from '@/features/auth/useSession';
import type { Role } from '@/features/auth/authApi';
import { useDepartments } from '@/features/departments/departmentsApi';
import { useCan, useWorkspace } from '@/features/workspaces/useWorkspace';
import { errorMessage } from '@/lib/formErrors';
import { InviteDialog } from './InviteDialog';
import { OffboardDialog } from './OffboardDialog';
import {
  PAGE_SIZE,
  useInvitationMutations,
  useInvitations,
  useMembers,
  useUpdateMember,
  type Member,
  type MemberFilters,
} from './membersApi';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function MembersTable({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const [offboarding, setOffboarding] = useState<Member | null>(null);
  const { data: session } = useSession();
  const [filters, setFilters] = useState<MemberFilters>({ page: 1, search: '', role: '' });
  const { data, error, isPending, isPlaceholderData, refetch } = useMembers(orgId, filters);
  const { data: departments = [] } = useDepartments(orgId);
  const update = useUpdateMember(orgId);

  const change = (userId: string, changes: { role?: Role; departmentId?: string | null }) =>
    update.mutate(
      { userId, ...changes },
      {
        onSuccess: () => toast.success('Member updated'),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(filters.search || filters.role);

  return (
    <section
      aria-labelledby="members-heading"
      className="rounded-panel border border-border bg-surface"
    >
      <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row sm:items-center">
        <h2 id="members-heading" className="sr-only">
          Members
        </h2>
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-faint"
            aria-hidden
          />
          <TextInput
            type="search"
            aria-label="Search members"
            placeholder="Search by name or email"
            className="pl-8"
            value={filters.search}
            onChange={(event) => setFilters({ ...filters, search: event.target.value, page: 1 })}
          />
        </div>
        <SelectInput
          aria-label="Filter by role"
          className="sm:w-40"
          value={filters.role}
          onChange={(event) =>
            setFilters({ ...filters, role: event.target.value as Role | '', page: 1 })
          }
        >
          <option value="">All roles</option>
          <option value="admin">Admin</option>
          <option value="manager">Manager</option>
          <option value="employee">Employee</option>
        </SelectInput>
      </div>

      {isPending ? (
        <TableSkeleton />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data.items.length === 0 ? (
        <EmptyState
          title={filtered ? 'No members match these filters' : 'No members yet'}
          description={
            filtered
              ? 'Try a different search or role.'
              : 'Invite people to give them access to this workspace.'
          }
          action={
            filtered ? (
              <Button onClick={() => setFilters({ page: 1, search: '', role: '' })}>
                Clear filters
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
                    Name
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Role
                  </th>
                  <th scope="col" className="hidden px-4 py-2 font-medium md:table-cell">
                    Department
                  </th>
                  <th scope="col" className="hidden px-4 py-2 font-medium lg:table-cell">
                    Joined
                  </th>
                  {canManage && (
                    <th scope="col" className="w-24 px-4 py-2">
                      <span className="sr-only">Actions</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.items.map((member) => {
                  const isSelf = member.userId === session?.user.id;
                  return (
                    <tr key={member.userId} className="border-b border-border last:border-0">
                      <td className="px-4 py-2.5">
                        <div className="font-medium">
                          {member.name}{' '}
                          {isSelf && <span className="font-normal text-ink-faint">(you)</span>}
                        </div>
                        <div className="text-[13px] text-ink-muted">{member.email}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        {canManage ? (
                          <SelectInput
                            aria-label={`Role for ${member.name}`}
                            className="h-8 w-32"
                            value={member.role}
                            disabled={update.isPending}
                            onChange={(event) =>
                              change(member.userId, { role: event.target.value as Role })
                            }
                          >
                            <option value="admin">Admin</option>
                            <option value="manager">Manager</option>
                            <option value="employee">Employee</option>
                          </SelectInput>
                        ) : (
                          <Badge tone={member.role === 'admin' ? 'accent' : 'neutral'}>
                            {member.role}
                          </Badge>
                        )}
                      </td>
                      <td className="hidden px-4 py-2.5 md:table-cell">
                        {canManage ? (
                          <SelectInput
                            aria-label={`Department for ${member.name}`}
                            className="h-8 w-44"
                            value={member.departmentId ?? ''}
                            disabled={update.isPending}
                            onChange={(event) =>
                              change(member.userId, { departmentId: event.target.value || null })
                            }
                          >
                            <option value="">None</option>
                            {departments.map((department) => (
                              <option key={department.id} value={department.id}>
                                {department.name}
                              </option>
                            ))}
                          </SelectInput>
                        ) : (
                          (departments.find((d) => d.id === member.departmentId)?.name ?? (
                            <span className="text-ink-faint">None</span>
                          ))
                        )}
                      </td>
                      <td className="hidden px-4 py-2.5 text-ink-muted lg:table-cell">
                        {dateFormat.format(new Date(member.joinedAt))}
                      </td>
                      {canManage && (
                        <td className="px-4 py-2.5 text-right">
                          {!isSelf && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Offboard ${member.name}`}
                              onClick={() => setOffboarding(member)}
                            >
                              Offboard
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-border px-4 py-2 text-[13px] text-ink-muted">
            <span>
              {total} {total === 1 ? 'member' : 'members'}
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
      <OffboardDialog orgId={orgId} member={offboarding} onClose={() => setOffboarding(null)} />
    </section>
  );
}

function InvitationsTable({ orgId }: { orgId: string }) {
  const { data, error, isPending, refetch } = useInvitations(orgId, true);
  const { revoke } = useInvitationMutations(orgId);

  return (
    <section
      aria-labelledby="invitations-heading"
      className="rounded-panel border border-border bg-surface"
    >
      <h2 id="invitations-heading" className="border-b border-border px-4 py-3 font-medium">
        Pending invitations
      </h2>
      {isPending ? (
        <TableSkeleton rows={2} />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data.length === 0 ? (
        <EmptyState
          title="No pending invitations"
          description="Invitations you send appear here until they are accepted or expire."
        />
      ) : (
        <ul>
          {data.map((invitation) => (
            <li
              key={invitation.id}
              className="flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-0"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{invitation.email}</div>
                <div className="text-[13px] text-ink-muted">
                  {invitation.status === 'expired' ? 'Expired' : 'Expires'}{' '}
                  {dateFormat.format(new Date(invitation.expiresAt))}
                </div>
              </div>
              <Badge tone={invitation.status === 'expired' ? 'warning' : 'neutral'}>
                {invitation.status === 'expired' ? 'expired' : invitation.role}
              </Badge>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Revoke invitation for ${invitation.email}`}
                loading={revoke.isPending && revoke.variables === invitation.id}
                onClick={() =>
                  revoke.mutate(invitation.id, {
                    onSuccess: () => toast.success('Invitation revoked'),
                    onError: (e) => toast.error(errorMessage(e)),
                  })
                }
              >
                <X className="size-4" aria-hidden /> Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PeoplePage() {
  const workspace = useWorkspace();
  const canManage = useCan('members:manage');
  const canInvite = useCan('invitations:manage');
  const [inviteOpen, setInviteOpen] = useState(false);
  if (!workspace) return null;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">People</h1>
          <p className="text-ink-muted">Members of {workspace.name} and their roles.</p>
        </div>
        {canInvite && (
          <Button variant="primary" onClick={() => setInviteOpen(true)}>
            <Plus className="size-4" aria-hidden /> Invite
          </Button>
        )}
      </header>
      <MembersTable orgId={workspace.organizationId} canManage={canManage} />
      {canInvite && <InvitationsTable orgId={workspace.organizationId} />}
      {canInvite && (
        <InviteDialog
          orgId={workspace.organizationId}
          open={inviteOpen}
          onOpenChange={setInviteOpen}
        />
      )}
    </div>
  );
}
