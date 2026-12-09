/**
 * API hooks for the credential vault. Secrets only travel in two places: the admin saving a new
 * version (request body) and a person with access revealing it (response, never cached).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/apiClient';

export interface CredentialVersion {
  version: number;
  preview: string;
  createdAt: string;
  createdBy: string;
  current: boolean;
}

export interface VerifyResult {
  status: 'valid' | 'rejected' | 'unavailable';
  message: string;
  version: number;
}

export const useCredentialVersions = (orgId: string, resourceId: string, enabled: boolean) =>
  useQuery({
    queryKey: ['org', orgId, 'credential', resourceId],
    queryFn: () =>
      apiRequest<CredentialVersion[]>(`/orgs/${orgId}/resources/${resourceId}/credential`),
    enabled: enabled && Boolean(orgId && resourceId),
    gcTime: 0,
  });

export function useCredentialMutations(orgId: string, resourceId: string) {
  const queryClient = useQueryClient();
  const base = `/orgs/${orgId}/resources/${resourceId}/credential`;
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'credential', resourceId] });
    void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'resources'] });
  };
  return {
    save: useMutation({
      mutationFn: (secret: string) =>
        apiRequest<CredentialVersion>(base, { method: 'PUT', body: { secret } }),
      onSuccess: refresh,
    }),
    verify: useMutation({
      mutationFn: () => apiRequest<VerifyResult>(`${base}/verify`, { method: 'POST' }),
      onSuccess: refresh,
    }),
  };
}

/** Reveals the current secret. Not a query, so the secret is never kept in the shared cache. */
export const revealCredential = (orgId: string, resourceId: string) =>
  apiRequest<{ secret: string; version: number }>(
    `/orgs/${orgId}/resources/${resourceId}/credential/reveal`,
    {
      method: 'POST',
    },
  );
