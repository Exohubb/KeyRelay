/**
 * "At a glance" panel for admins and managers, built from real workspace data.
 * Managers see their own team's numbers, and the panel says so.
 */
import { Skeleton } from '@/components/ui/StateViews';
import { useCan, useWorkspace } from '@/features/workspaces/useWorkspace';
import { MECHANISM_LABELS, type AccessMechanism } from '@/features/resources/resourcesApi';
import { useOverviewAnalytics } from './analyticsApi';

const number = new Intl.NumberFormat();
const percent = (value: number) => `${Math.round(value * 100)}%`;
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <dt className="text-[13px] text-ink-muted">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
      {note && <dd className="text-[13px] text-ink-muted">{note}</dd>}
    </div>
  );
}

export function AnalyticsPanel() {
  const workspace = useWorkspace();
  const allowed = useCan('analytics:read');
  const { data, isPending, error } = useOverviewAnalytics(workspace?.organizationId ?? '', allowed);
  if (!allowed) return null;

  if (isPending) {
    return (
      <section
        aria-label="At a glance"
        className="rounded-panel border border-border bg-surface p-4"
      >
        <Skeleton className="h-24" />
      </section>
    );
  }
  if (error) return null;

  const { requestsLast30Days: requests } = data;
  const maxRequests = Math.max(1, ...data.gatewayUsage.map((day) => day.requests));
  const mechanisms = Object.entries(data.activeAccess.byMechanism)
    .map(
      ([key, count]) =>
        `${count} ${MECHANISM_LABELS[key as AccessMechanism]?.toLowerCase() ?? key}`,
    )
    .join(', ');

  return (
    <section
      aria-labelledby="glance-heading"
      className="rounded-panel border border-border bg-surface"
    >
      <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
        <h2 id="glance-heading" className="font-medium">
          At a glance
        </h2>
        <span className="text-[13px] text-ink-muted">
          {data.scope === 'team' ? 'Your team' : 'Whole workspace'}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 p-4 md:grid-cols-4">
        <Figure
          label="Active access"
          value={number.format(data.activeAccess.total)}
          note={mechanisms || undefined}
        />
        <Figure
          label="Requests, last 30 days"
          value={number.format(requests.total)}
          note={requests.pending > 0 ? `${requests.pending} waiting` : 'none waiting'}
        />
        <Figure
          label="Approval rate"
          value={
            requests.approvalRate === null ? 'No decisions yet' : percent(requests.approvalRate)
          }
          note={
            requests.averageDecisionHours === null
              ? undefined
              : `about ${requests.averageDecisionHours < 1 ? 'under an hour' : `${requests.averageDecisionHours.toFixed(1)} hours`} to decide`
          }
        />
        <Figure label="Ending within 7 days" value={number.format(data.expiringWithin7Days)} />
      </dl>

      {(data.needsAttention > 0 || data.resourcesNeedingCredentialFix > 0) && (
        <ul className="border-t border-border px-4 py-3 text-warning">
          {data.needsAttention > 0 && (
            <li>
              {data.needsAttention} {data.needsAttention === 1 ? 'access has' : 'accesses have'}{' '}
              failed or could not be removed. Check Active access.
            </li>
          )}
          {data.resourcesNeedingCredentialFix > 0 && (
            <li>
              {data.resourcesNeedingCredentialFix}{' '}
              {data.resourcesNeedingCredentialFix === 1 ? 'resource has' : 'resources have'} a
              credential the provider rejected.
            </li>
          )}
        </ul>
      )}

      <div className="grid gap-6 border-t border-border p-4 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-[13px] font-medium text-ink-muted">Most used resources</h3>
          {data.topResources.length === 0 ? (
            <p className="text-ink-muted">No active access yet.</p>
          ) : (
            <ol className="flex flex-col gap-1.5">
              {data.topResources.map((resource) => (
                <li key={resource.resourceId} className="flex justify-between gap-3">
                  <span className="truncate">{resource.name}</span>
                  <span className="tabular-nums text-ink-muted">
                    {resource.activeGrants} {resource.activeGrants === 1 ? 'person' : 'people'}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div>
          <h3 className="mb-2 text-[13px] font-medium text-ink-muted">
            Gateway requests, last 7 days
          </h3>
          <div
            role="img"
            aria-label={`${data.gatewayUsage.reduce((sum, day) => sum + day.requests, 0)} gateway requests in the last 7 days`}
            className="flex h-16 items-end gap-1.5"
          >
            {data.gatewayUsage.map((day) => (
              <div key={day.date} className="flex flex-1 flex-col items-center gap-1">
                <div
                  title={`${day.requests} requests`}
                  className="w-full rounded-t-[3px] bg-accent"
                  style={{
                    height: `${Math.max(day.requests === 0 ? 2 : 6, (day.requests / maxRequests) * 48)}px`,
                    opacity: day.requests === 0 ? 0.25 : 1,
                  }}
                />
                <span className="text-[11px] text-ink-faint">
                  {shortDay.format(new Date(day.date))}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
