/**
 * API hook for workspace analytics (admins and managers).
 */
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/apiClient';

export interface OverviewAnalytics {
  scope: 'workspace' | 'team';
  activeAccess: { total: number; byMechanism: Record<string, number> };
  expiringWithin7Days: number;
  needsAttention: number;
  requestsLast30Days: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    approvalRate: number | null;
    averageDecisionHours: number | null;
  };
  topResources: { resourceId: string; name: string; activeGrants: number }[];
  resourcesNeedingCredentialFix: number;
  gatewayUsage: { date: string; requests: number; tokens: number }[];
}

export const useOverviewAnalytics = (orgId: string, enabled: boolean) =>
  useQuery({
    queryKey: ['org', orgId, 'analytics'],
    queryFn: () => apiRequest<OverviewAnalytics>(`/orgs/${orgId}/analytics/overview`),
    enabled: enabled && Boolean(orgId),
  });
