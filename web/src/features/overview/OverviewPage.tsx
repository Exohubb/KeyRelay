/**
 * Workspace overview. Shows real workspace state and, for admins, the setup steps still open.
 * Nothing here is placeholder data: counts and checklist items come from the API.
 */
import { Check, Circle } from 'lucide-react';
import { Link } from 'react-router';
import { Skeleton } from '@/components/ui/StateViews';
import { useDepartments } from '@/features/departments/departmentsApi';
import { useInvitations, useMembers } from '@/features/members/membersApi';
import { useCan, useWorkspace } from '@/features/workspaces/useWorkspace';

const everyone = { page: 1, search: '', role: '' } as const;

export function OverviewPage() {
  const workspace = useWorkspace();
  const canSeeMembers = useCan('members:read');
  const isAdmin = workspace?.role === 'admin';
  const orgId = workspace?.organizationId ?? '';
  const departments = useDepartments(orgId);
  const members = useMembers(canSeeMembers ? orgId : '', everyone);
  const invitations = useInvitations(orgId, isAdmin);
  if (!workspace) return null;

  const steps = [
    {
      done: (members.data?.total ?? 0) > 1 || (invitations.data?.length ?? 0) > 0,
      label: 'Invite your team',
      to: 'people',
    },
    { done: (departments.data?.length ?? 0) > 0, label: 'Create a department', to: 'departments' },
    {
      done: (departments.data ?? []).some((d) => d.managers.length > 0),
      label: 'Assign a department manager',
      to: 'departments',
    },
  ];
  const loadingSteps = departments.isPending || members.isPending || invitations.isPending;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">{workspace.name}</h1>
        <p className="text-ink-muted">You are signed in as {workspace.role}.</p>
      </header>

      {isAdmin && (
        <section
          aria-labelledby="setup-heading"
          className="rounded-panel border border-border bg-surface"
        >
          <h2 id="setup-heading" className="border-b border-border px-4 py-3 font-medium">
            Workspace setup
          </h2>
          {loadingSteps ? (
            <div className="p-4">
              <Skeleton className="h-16" />
            </div>
          ) : (
            <ul>
              {steps.map((step) => (
                <li
                  key={step.label}
                  className="flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-0"
                >
                  {step.done ? (
                    <Check className="size-4 text-success" aria-label="Done" />
                  ) : (
                    <Circle className="size-4 text-ink-faint" aria-label="Not done" />
                  )}
                  <span className={step.done ? 'text-ink-muted line-through' : ''}>
                    {step.label}
                  </span>
                  {!step.done && (
                    <Link to={step.to} className="ml-auto font-medium text-accent hover:underline">
                      Open
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <p className="max-w-prose text-ink-muted">
        Resources, access requests and the credential vault are added in the next stages of
        KeyRelay.
      </p>
    </div>
  );
}
