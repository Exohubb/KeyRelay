/**
 * Display formatting for durations and dates, kept in one place so wording stays consistent.
 */
const HOURS_PER_DAY = 24;

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`;

/** 72 -> "3 days", 8 -> "8 hours", 30 -> "30 hours" (only whole days are shown as days). */
export function formatDuration(hours: number): string {
  return hours % HOURS_PER_DAY === 0 ? plural(hours / HOURS_PER_DAY, 'day') : plural(hours, 'hour');
}

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
export const formatDate = (value: string | Date) => dateFormatter.format(new Date(value));
export const formatDateTime = (value: string | Date) => dateTimeFormatter.format(new Date(value));

const relativeFormatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/** "in 3 days", "in 2 hours", "5 minutes ago". Chooses the largest sensible unit. */
export function formatRelative(value: string | Date, now = new Date()): string {
  const seconds = Math.round((new Date(value).getTime() - now.getTime()) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size)
      return relativeFormatter.format(Math.round(seconds / size), unit);
  }
  return relativeFormatter.format(seconds, 'second');
}
