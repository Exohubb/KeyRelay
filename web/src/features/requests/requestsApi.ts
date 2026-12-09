/**
 * Types and API hooks for access requests, reviewer decisions and the review queue.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, apiRequestWithMeta } from '@/lib/apiClient';

export type RequestStatus = 'pending' | 'needs_info' | 'approved' | 'rejected' | 'cancelled';

export interface AccessRequest {
  id: string;
  type: 'new' | 'renewal';
  status: RequestStatus;
  permissionLevel: string;
  durationHours: number;
  reason: string;
  createdAt: string;
  resource: {
    id: string;
    name: string;
    provider: string | null;
    permissionLevels: string[];
    maxDurationHours: number;
    mechanism: 'vault' | 'gateway' | 'direct';
    /** Set for gateway resources: the most requests per day a reviewer can allow. */
    gatewayDailyRequestLimit: number | null;
  };
  requester: { id: string; name: string; email: string };
  thread: {
    author: { id: string; name: string };
    kind: 'info_request' | 'reply';
    message: string;
    createdAt: string;
  }[];
  decision: {
    decidedAt: string;
    note: string | null;
    permissionLevel: string | null;
    durationHours: number | null;
    automatic: boolean;
  } | null;
}

export type RequestFilter = 'open' | 'approved' | 'rejected' | 'all';
export const REQUEST_PAGE_SIZE = 20;

export const useMyRequests = (orgId: string, status: RequestFilter = 'all') =>
  useQuery({
    queryKey: ['org', orgId, 'requests', 'mine', status],
    queryFn: () =>
      apiRequest<AccessRequest[]>(`/orgs/${orgId}/requests/mine?status=${status}&pageSize=50`),
    enabled: Boolean(orgId),
  });

export const useReviewRequests = (
  orgId: string,
  status: RequestFilter,
  page: number,
  enabled: boolean,
) =>
  useQuery({
    queryKey: ['org', orgId, 'requests', 'review', status, page],
    queryFn: async () => {
      const result = await apiRequestWithMeta<AccessRequest[]>(
        `/orgs/${orgId}/requests/review?status=${status}&page=${page}&pageSize=${REQUEST_PAGE_SIZE}`,
      );
      return { items: result.data, total: result.meta?.total ?? result.data.length };
    },
    placeholderData: keepPreviousData,
    enabled: enabled && Boolean(orgId),
  });

/** Number of requests waiting for the current reviewer. Refreshes so the sidebar badge stays current. */
export const useReviewCount = (orgId: string, enabled: boolean) =>
  useQuery({
    queryKey: ['org', orgId, 'requests', 'review-count'],
    queryFn: () => apiRequest<{ open: number }>(`/orgs/${orgId}/requests/review/count`),
    enabled: enabled && Boolean(orgId),
    refetchInterval: 60_000,
  });

export function useRequestMutations(orgId: string) {
  const queryClient = useQueryClient();
  const base = `/orgs/${orgId}/requests`;
  /** Any decision can change requests, grants and the catalog's per-resource state. */
  const refresh = () => {
    for (const area of ['requests', 'grants', 'resources']) {
      void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
    }
  };
  const post = <T>(path: string, body?: unknown) =>
    apiRequest<T>(`${base}${path}`, { method: 'POST', body: body ?? {} });

  return {
    create: useMutation({
      mutationFn: (input: {
        resourceId: string;
        permissionLevel: string;
        durationHours: number;
        reason: string;
      }) => post<AccessRequest>('', input),
      onSuccess: refresh,
    }),
    renew: useMutation({
      mutationFn: ({
        grantId,
        ...input
      }: {
        grantId: string;
        durationHours: number;
        reason: string;
      }) =>
        apiRequest<AccessRequest>(`/orgs/${orgId}/grants/${grantId}/renewals`, {
          method: 'POST',
          body: input,
        }),
      onSuccess: refresh,
    }),
    cancel: useMutation({
      mutationFn: (id: string) => post<AccessRequest>(`/${id}/cancel`),
      onSuccess: refresh,
    }),
    reply: useMutation({
      mutationFn: ({ id, message }: { id: string; message: string }) =>
        post<AccessRequest>(`/${id}/reply`, { message }),
      onSuccess: refresh,
    }),
    approve: useMutation({
      mutationFn: ({
        id,
        ...input
      }: {
        id: string;
        permissionLevel?: string;
        durationHours?: number;
        dailyRequestLimit?: number;
        note?: string;
      }) => post<AccessRequest>(`/${id}/approve`, input),
      onSuccess: refresh,
    }),
    reject: useMutation({
      mutationFn: ({ id, note }: { id: string; note: string }) =>
        post<AccessRequest>(`/${id}/reject`, { note }),
      onSuccess: refresh,
    }),
    requestInfo: useMutation({
      mutationFn: ({ id, message }: { id: string; message: string }) =>
        post<AccessRequest>(`/${id}/request-info`, { message }),
      onSuccess: refresh,
    }),
  };
}
