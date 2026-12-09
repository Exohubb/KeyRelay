/**
 * API hooks for virtual API keys. The full key is returned once, by the create call only.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/apiClient';

export interface VirtualKey {
  id: string;
  grantId: string;
  hint: string;
  status: 'active' | 'revoked';
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface CreatedKey extends VirtualKey {
  key: string;
  gatewayBaseUrl: string;
}

export const useMyKeys = (orgId: string) =>
  useQuery({
    queryKey: ['org', orgId, 'keys', 'mine'],
    queryFn: () => apiRequest<VirtualKey[]>(`/orgs/${orgId}/keys/mine`),
    enabled: Boolean(orgId),
  });

export function useKeyMutations(orgId: string) {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'keys'] });
  return {
    create: useMutation({
      mutationFn: (grantId: string) =>
        apiRequest<CreatedKey>(`/orgs/${orgId}/grants/${grantId}/keys`, { method: 'POST' }),
      onSuccess: refresh,
    }),
    revoke: useMutation({
      mutationFn: (keyId: string) =>
        apiRequest<VirtualKey>(`/orgs/${orgId}/keys/${keyId}/revoke`, { method: 'POST' }),
      onSuccess: refresh,
    }),
  };
}
