/**
 * Types and API hooks for access grants.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, apiRequestWithMeta } from '@/lib/apiClient';
import type { AccessMechanism } from '@/features/resources/resourcesApi';

export interface Grant {
  id: string;
  resource: {
    id: string;
    name: string;
    provider: string | null;
    maxDurationHours: number;
    githubRepo: string | null;
  };
  user: { id: string; name: string; email: string };
  permissionLevel: string;
  mechanism: AccessMechanism;
  externalUser: string | null;
  syncError: string | null;
  stalled: boolean;
  status: string;
  expiresAt: string;
  createdAt: string;
  revokedAt: string | null;
  revocationReason: string | null;
}

export type GrantStatusFilter = 'current' | 'ending' | 'expired' | 'revoked' | '';
export const GRANT_PAGE_SIZE = 20;

export const useMyGrants = (orgId: string) =>
  useQuery({
    queryKey: ['org', orgId, 'grants', 'mine'],
    queryFn: () => apiRequest<Grant[]>(`/orgs/${orgId}/grants/mine`),
    enabled: Boolean(orgId),
  });

export const useAllGrants = (
  orgId: string,
  filters: { page: number; search: string; status: GrantStatusFilter },
  enabled: boolean,
) =>
  useQuery({
    queryKey: ['org', orgId, 'grants', 'all', filters],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(filters.page),
        pageSize: String(GRANT_PAGE_SIZE),
      });
      if (filters.search) params.set('search', filters.search);
      if (filters.status) params.set('status', filters.status);
      const result = await apiRequestWithMeta<Grant[]>(`/orgs/${orgId}/grants?${params}`);
      return { items: result.data, total: result.meta?.total ?? result.data.length };
    },
    placeholderData: keepPreviousData,
    enabled: enabled && Boolean(orgId),
  });

export function useRevokeGrant(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      apiRequest<Grant>(`/orgs/${orgId}/grants/${id}/revoke`, { method: 'POST', body: { reason } }),
    onSuccess: () => {
      for (const area of ['grants', 'resources'])
        void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
    },
  });
}
