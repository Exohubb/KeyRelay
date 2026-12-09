/**
 * Daily request chart for the usage pages. Colors come from the design tokens so it follows the theme.
 */
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DailyUsage } from './usageApi';

const shortDate = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

export function UsageChart({ days }: { days: DailyUsage[] }) {
  const total = days.reduce((sum, day) => sum + day.requests, 0);
  const summary = `${total} requests in the last ${days.length} days`;

  return (
    <figure className="m-0">
      <figcaption className="sr-only">{summary}</figcaption>
      <div role="img" aria-label={summary} className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid vertical={false} stroke="var(--kr-border)" />
            <XAxis
              dataKey="date"
              tickFormatter={(value: string) => shortDate.format(new Date(value))}
              tick={{ fill: 'var(--kr-ink-muted)', fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: 'var(--kr-ink-muted)', fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--kr-subtle)' }}
              contentStyle={{
                background: 'var(--kr-surface)',
                border: '1px solid var(--kr-border)',
                borderRadius: 6,
                fontSize: 13,
              }}
              labelFormatter={(value) => shortDate.format(new Date(String(value)))}
              formatter={(value, name) => [
                String(value),
                name === 'requests' ? 'Requests' : 'Failed',
              ]}
            />
            <Bar dataKey="requests" fill="var(--kr-accent)" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
