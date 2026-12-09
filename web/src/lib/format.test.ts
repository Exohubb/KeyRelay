/**
 * Tests duration and relative-time formatting.
 */
import { describe, expect, it } from 'vitest';
import { formatDuration, formatRelative } from './format';

describe('formatDuration', () => {
  it('uses days for whole days and hours otherwise', () => {
    expect(formatDuration(24)).toBe('1 day');
    expect(formatDuration(72)).toBe('3 days');
    expect(formatDuration(1)).toBe('1 hour');
    expect(formatDuration(30)).toBe('30 hours');
  });
});

describe('formatRelative', () => {
  const now = new Date('2026-01-10T12:00:00Z');
  it('describes the future and the past with the right unit', () => {
    expect(formatRelative('2026-01-13T12:00:00Z', now)).toBe('in 3 days');
    expect(formatRelative('2026-01-10T14:00:00Z', now)).toBe('in 2 hours');
    expect(formatRelative('2026-01-10T11:30:00Z', now)).toBe('30 minutes ago');
  });
});
