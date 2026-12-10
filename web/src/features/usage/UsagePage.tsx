/**
 * Usage page: your own gateway usage (for people who use access), and for admins and managers the
 * usage of the people they oversee. Admins do not use access, so they see only the second part.
 */
import { useState } from 'react';
import { SelectInput } from '@/components/ui/Field';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/StateViews';
import { useCan, useWorkspace } from '@/features/workspaces/useWorkspace';
import { formatRelative } from '@/lib/format';
import { UsageChart } from './UsageChart';
import { useMyUsage, useTeamUsage } from './usageApi';

const number = new Intl.NumberFormat();

export function UsagePage() {
  const workspace = useWorkspace();
  const canSeeTeam = useCan('grants:manage');
  const usesAccess = useCan('requests:create');
  const [days, setDays] = useState(7);
  const orgId = workspace?.organizationId ?? '';
  const mine = useMyUsage(orgId, days, usesAccess);
  const team = useTeamUsage(orgId, days, canSeeTeam);
  if (!workspace) return null;

  const totals = (mine.data?.days ?? []).reduce(
    (sum, day) => ({
      requests: sum.requests + day.requests,
      tokens: sum.tokens + day.tokens,
      errors: sum.errors + day.errors,
    }),
    { requests: 0, tokens: 0, errors: 0 },
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Usage</h1>
          <p className="text-ink-muted">
            {usesAccess
              ? 'Requests made through the API gateway.'
              : 'Requests made through the API gateway, by person.'}
          </p>
        </div>
        <SelectInput
          aria-label="Time range"
          className="w-44"
          value={days}
          onChange={(event) => setDays(Number(event.target.value))}
        >
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </SelectInput>
      </header>

      {usesAccess && (
        <section
          aria-labelledby="my-usage"
          className="rounded-panel border border-border bg-surface"
        >
          <h2 id="my-usage" className="border-b border-border px-4 py-3 font-medium">
            Your usage
          </h2>
          {mine.isPending ? (
            <div className="p-4">
              <Skeleton className="h-48" />
            </div>
          ) : mine.error ? (
            <ErrorState error={mine.error} onRetry={() => void mine.refetch()} />
          ) : totals.requests === 0 ? (
            <EmptyState
              title="No gateway requests yet"
              description="Requests you send with your API keys are counted here."
            />
          ) : (
            <div className="flex flex-col gap-4 p-4">
              <dl className="flex flex-wrap gap-x-8 gap-y-2">
                <div>
                  <dt className="text-[13px] text-ink-muted">Requests</dt>
                  <dd className="text-lg font-semibold">{number.format(totals.requests)}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-ink-muted">Tokens</dt>
                  <dd className="text-lg font-semibold">{number.format(totals.tokens)}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-ink-muted">Failed or blocked</dt>
                  <dd className="text-lg font-semibold">{number.format(totals.errors)}</dd>
                </div>
              </dl>
              <UsageChart days={mine.data.days} />
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-border text-xs text-ink-muted">
                    <th scope="col" className="py-2 font-medium">
                      Resource
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      Requests
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      Tokens
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {mine.data.byResource.map((row) => (
                    <tr key={row.resourceId} className="border-b border-border last:border-0">
                      <td className="py-2">{row.name}</td>
                      <td className="py-2 text-right tabular-nums">
                        {number.format(row.requests)}
                      </td>
                      <td className="py-2 text-right tabular-nums">{number.format(row.tokens)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {canSeeTeam && (
        <section
          aria-labelledby="team-usage"
          className="rounded-panel border border-border bg-surface"
        >
          <h2 id="team-usage" className="border-b border-border px-4 py-3 font-medium">
            {workspace.role === 'admin' ? 'Usage by person' : 'Usage by your team'}
          </h2>
          {team.isPending ? (
            <div className="p-4">
              <Skeleton className="h-24" />
            </div>
          ) : team.error ? (
            <ErrorState error={team.error} onRetry={() => void team.refetch()} />
          ) : team.data.byUser.length === 0 ? (
            <EmptyState
              title="No usage in this period"
              description="People who use their gateway keys show up here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-border text-xs text-ink-muted">
                    <th scope="col" className="px-4 py-2 font-medium">
                      Person
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Requests
                    </th>
                    <th
                      scope="col"
                      className="hidden px-4 py-2 text-right font-medium sm:table-cell"
                    >
                      Tokens
                    </th>
                    <th
                      scope="col"
                      className="hidden px-4 py-2 text-right font-medium sm:table-cell"
                    >
                      Failed
                    </th>
                    <th
                      scope="col"
                      className="hidden px-4 py-2 text-right font-medium md:table-cell"
                    >
                      Last used
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {team.data.byUser.map((row) => (
                    <tr key={row.userId} className="border-b border-border last:border-0">
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{row.name}</div>
                        <div className="text-[13px] text-ink-muted">{row.email}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {number.format(row.requests)}
                      </td>
                      <td className="hidden px-4 py-2.5 text-right tabular-nums sm:table-cell">
                        {number.format(row.tokens)}
                      </td>
                      <td className="hidden px-4 py-2.5 text-right tabular-nums sm:table-cell">
                        {number.format(row.errors)}
                      </td>
                      <td className="hidden px-4 py-2.5 text-right text-ink-muted md:table-cell">
                        {formatRelative(row.lastUsedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
