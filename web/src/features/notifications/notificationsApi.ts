/**
 * API hooks for in-app notifications. The unread count refreshes in the background so the sidebar
 * badge stays current without a page reload.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, apiRequestWithMeta } from '@/lib/apiClient';

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt: string;
}

export const useNotifications = (orgId: string) =>
  useQuery({
    queryKey: ['org', orgId, 'notifications', 'list'],
    queryFn: async () => {
      const result = await apiRequestWithMeta<AppNotification[]>(
        `/orgs/${orgId}/notifications?pageSize=50`,
      );
      return result.data;
    },
    enabled: Boolean(orgId),
  });

export const useUnreadCount = (orgId: string) =>
  useQuery({
    queryKey: ['org', orgId, 'notifications', 'unread'],
    queryFn: () => apiRequest<{ unread: number }>(`/orgs/${orgId}/notifications/unread-count`),
    enabled: Boolean(orgId),
    refetchInterval: 30_000,
  });

export function useMarkRead(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) =>
      apiRequest<void>(`/orgs/${orgId}/notifications/read`, {
        method: 'POST',
        body: ids ? { ids } : {},
      }),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'notifications'] }),
  });
}
