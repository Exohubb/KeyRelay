/**
 * Workspace overview built only from real data: setup steps for admins, and a "needs attention"
 * list (requests to review, questions to answer, access ending soon).
 */
import { Check, Circle } from 'lucide-react';
import { Link } from 'react-router';
import { Skeleton } from '@/components/ui/StateViews';
import { useDepartments } from '@/features/departments/departmentsApi';
import { useMyGrants } from '@/features/grants/grantsApi';
import { useInvitations, useMembers } from '@/features/members/membersApi';
import { useMyRequests, useReviewCount } from '@/features/requests/requestsApi';
import { useResources } from '@/features/resources/resourcesApi';
import { useCan, useWorkspace } from '@/features/workspaces/useWorkspace';
import { AnalyticsPanel } from './AnalyticsPanel';
import { formatRelative } from '@/lib/format';
import { useNow } from '@/lib/useNow';

const everyone = { page: 1, search: '', role: '' } as const;
const allActiveResources = { page: 1, search: '', category: '', status: 'active' } as const;
const EXPIRING_SOON_MS = 3 * 24 * 60 * 60 * 1000;

interface AttentionItem {
  key: string;
  text: string;
  to: string;
  action: string;
}

export function OverviewPage() {
  const workspace = useWorkspace();
  const canSeeMembers = useCan('members:read');
  const canReview = useCan('requests:review');
  const usesAccess = useCan('requests:create');
  const isAdmin = workspace?.role === 'admin';
  const orgId = workspace?.organizationId ?? '';

  const departments = useDepartments(orgId);
  const members = useMembers(canSeeMembers ? orgId : '', everyone);
  const invitations = useInvitations(orgId, isAdmin);
  const resources = useResources(orgId, allActiveResources);
  const reviewCount = useReviewCount(orgId, canReview);
  // Admins manage the platform and hold no access, so they have no grants or requests to fetch.
  const myGrants = useMyGrants(usesAccess ? orgId : '');
  const myRequests = useMyRequests(usesAccess ? orgId : '');
  const now = useNow();
  if (!workspace) return null;

  const steps = [
    { done: (resources.data?.total ?? 0) > 0, label: 'Add a resource', to: 'resources' },
    { done: (departments.data?.length ?? 0) > 0, label: 'Create a department', to: 'departments' },
    {
      done: (departments.data ?? []).some((d) => d.managers.length > 0),
      label: 'Assign a department manager',
      to: 'departments',
    },
    {
      done: (members.data?.total ?? 0) > 1 || (invitations.data?.length ?? 0) > 0,
      label: 'Invite your team',
      to: 'people',
    },
  ];
  const loadingSteps =
    departments.isPending || members.isPending || invitations.isPending || resources.isPending;

  const attention: AttentionItem[] = [];
  if ((reviewCount.data?.open ?? 0) > 0) {
    const count = reviewCount.data?.open ?? 0;
    attention.push({
      key: 'review',
      text: `${count} access ${count === 1 ? 'request is' : 'requests are'} waiting for your review`,
      to: 'approvals',
      action: 'Review',
    });
  }
  for (const request of (myRequests.data ?? []).filter((r) => r.status === 'needs_info')) {
    attention.push({
      key: `info-${request.id}`,
      text: `A reviewer asked a question about your request for ${request.resource.name}`,
      to: 'my-access',
      action: 'Reply',
    });
  }
  for (const grant of (myGrants.data ?? []).filter(
    (g) => g.status === 'active' && new Date(g.expiresAt).getTime() - now < EXPIRING_SOON_MS,
  )) {
    attention.push({
      key: `expiring-${grant.id}`,
      text: `Your access to ${grant.resource.name} ends ${formatRelative(grant.expiresAt)}`,
      to: 'my-access',
      action: 'Renew',
    });
  }
  const attentionLoading = usesAccess && (myGrants.isPending || myRequests.isPending);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">{workspace.name}</h1>
        <p className="text-ink-muted">You are signed in as {workspace.role}.</p>
      </header>

      <section
        aria-labelledby="attention-heading"
        className="rounded-panel border border-border bg-surface"
      >
        <h2 id="attention-heading" className="border-b border-border px-4 py-3 font-medium">
          Needs your attention
        </h2>
        {attentionLoading ? (
          <div className="p-4">
            <Skeleton className="h-10" />
          </div>
        ) : attention.length === 0 ? (
          <p className="px-4 py-3 text-ink-muted">Nothing needs your attention right now.</p>
        ) : (
          <ul>
            {attention.map((item) => (
              <li
                key={item.key}
                className="flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-0"
              >
                <span>{item.text}</span>
                <Link
                  to={item.to}
                  className="ml-auto shrink-0 font-medium text-accent hover:underline"
                >
                  {item.action}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <AnalyticsPanel />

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
    </div>
  );
}
