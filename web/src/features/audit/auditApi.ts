/**
 * API hooks for the audit log (admins only).
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiRequestWithMeta } from '@/lib/apiClient';

export interface AuditEvent {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  actor: { id: string | null; name: string };
  metadata: Record<string, unknown>;
  ip: string | null;
  createdAt: string;
}

export interface AuditFilters {
  page: number;
  search: string;
  area: string;
}

export const AUDIT_PAGE_SIZE = 25;

export const useAuditLog = (orgId: string, filters: AuditFilters) =>
  useQuery({
    queryKey: ['org', orgId, 'audit', filters],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(filters.page),
        pageSize: String(AUDIT_PAGE_SIZE),
      });
      if (filters.search) params.set('search', filters.search);
      if (filters.area) params.set('action', filters.area);
      const result = await apiRequestWithMeta<AuditEvent[]>(`/orgs/${orgId}/audit?${params}`);
      return { items: result.data, total: result.meta?.total ?? result.data.length };
    },
    placeholderData: keepPreviousData,
    enabled: Boolean(orgId),
  });
