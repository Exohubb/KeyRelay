/**
 * API calls and hooks for members and invitations.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, apiRequestWithMeta } from '@/lib/apiClient';
import type { Role } from '@/features/auth/authApi';

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: Role;
  departmentId: string | null;
  joinedAt: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  status: 'pending' | 'expired';
  departmentId: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface MemberFilters {
  page: number;
  search: string;
  role: Role | '';
}

export const PAGE_SIZE = 20;

export const useMembers = (orgId: string, filters: MemberFilters) =>
  useQuery({
    queryKey: ['org', orgId, 'members', filters],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(filters.page),
        pageSize: String(PAGE_SIZE),
      });
      if (filters.search) params.set('search', filters.search);
      if (filters.role) params.set('role', filters.role);
      const result = await apiRequestWithMeta<Member[]>(`/orgs/${orgId}/members?${params}`);
      return { items: result.data, total: result.meta?.total ?? result.data.length };
    },
    placeholderData: keepPreviousData,
    enabled: Boolean(orgId),
  });

export function useUpdateMember(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      ...changes
    }: {
      userId: string;
      role?: Role;
      departmentId?: string | null;
    }) =>
      apiRequest<unknown>(`/orgs/${orgId}/members/${userId}`, { method: 'PATCH', body: changes }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'members'] }),
  });
}

export interface OffboardingResult {
  alreadyOffboarded: boolean;
  revokedNow: number;
  awaitingProviderConfirmation: number;
  cancelledRequests: number;
  stoppedManaging: number;
}

export function useOffboardMember(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      apiRequest<OffboardingResult>(`/orgs/${orgId}/members/${userId}/offboard`, {
        method: 'POST',
      }),
    onSettled: () => {
      for (const area of ['members', 'grants', 'requests', 'analytics']) {
        void queryClient.invalidateQueries({ queryKey: ['org', orgId, area] });
      }
    },
  });
}

export const useInvitations = (orgId: string, enabled: boolean) =>
  useQuery({
    queryKey: ['org', orgId, 'invitations'],
    queryFn: () => apiRequest<Invitation[]>(`/orgs/${orgId}/invitations`),
    enabled: enabled && Boolean(orgId),
  });

export function useInvitationMutations(orgId: string) {
  const queryClient = useQueryClient();
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'invitations'] });
  return {
    create: useMutation({
      mutationFn: (input: { email: string; role: Role; departmentId: string | null }) =>
        apiRequest<Invitation & { inviteUrl: string }>(`/orgs/${orgId}/invitations`, {
          method: 'POST',
          body: input,
        }),
      onSuccess: refresh,
    }),
    revoke: useMutation({
      mutationFn: (id: string) =>
        apiRequest<void>(`/orgs/${orgId}/invitations/${id}`, { method: 'DELETE' }),
      onSuccess: refresh,
    }),
  };
}

/** Active managers and admins, used when choosing department managers. Capped at 100 by the API. */
export const useManagerCandidates = (orgId: string, enabled: boolean) =>
  useQuery({
    queryKey: ['org', orgId, 'members', 'manager-candidates'],
    queryFn: async () => {
      const result = await apiRequest<Member[]>(`/orgs/${orgId}/members?pageSize=100`);
      return result.filter((member) => member.role !== 'employee');
    },
    enabled,
  });
