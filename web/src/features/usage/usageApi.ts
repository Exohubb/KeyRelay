/**
 * API hooks for gateway usage reports.
 */
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/apiClient';

export interface DailyUsage {
  date: string;
  requests: number;
  tokens: number;
  errors: number;
}

export interface UsageSummary {
  days: DailyUsage[];
  byResource: {
    resourceId: string;
    name: string;
    requests: number;
    tokens: number;
    errors: number;
  }[];
}

export interface TeamUsage {
  summary: UsageSummary;
  byUser: {
    userId: string;
    name: string;
    email: string;
    requests: number;
    tokens: number;
    errors: number;
    lastUsedAt: string;
  }[];
}

export const useMyUsage = (orgId: string, days = 7, enabled = true) =>
  useQuery({
    queryKey: ['org', orgId, 'usage', 'mine', days],
    queryFn: () => apiRequest<UsageSummary>(`/orgs/${orgId}/usage/mine?days=${days}`),
    enabled: enabled && Boolean(orgId),
  });

export const useTeamUsage = (orgId: string, days: number, enabled: boolean) =>
  useQuery({
    queryKey: ['org', orgId, 'usage', 'team', days],
    queryFn: () => apiRequest<TeamUsage>(`/orgs/${orgId}/usage/team?days=${days}`),
    enabled: enabled && Boolean(orgId),
  });
