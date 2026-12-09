/**
 * API calls and hooks for departments.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/apiClient';

export interface Department {
  id: string;
  name: string;
  managerIds: string[];
  managers: { id: string; name: string }[];
}

export const departmentsKey = (orgId: string) => ['org', orgId, 'departments'] as const;

export const useDepartments = (orgId: string) =>
  useQuery({
    queryKey: departmentsKey(orgId),
    queryFn: () => apiRequest<Department[]>(`/orgs/${orgId}/departments`),
    enabled: Boolean(orgId),
  });

export function useDepartmentMutations(orgId: string) {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: departmentsKey(orgId) });
    void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'members'] });
  };
  return {
    create: useMutation({
      mutationFn: (input: { name: string; managerIds: string[] }) =>
        apiRequest<Department>(`/orgs/${orgId}/departments`, { method: 'POST', body: input }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...input }: { id: string; name: string; managerIds: string[] }) =>
        apiRequest<Department>(`/orgs/${orgId}/departments/${id}`, {
          method: 'PATCH',
          body: input,
        }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        apiRequest<void>(`/orgs/${orgId}/departments/${id}`, { method: 'DELETE' }),
      onSuccess: refresh,
    }),
  };
}
