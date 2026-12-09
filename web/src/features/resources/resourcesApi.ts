/**
 * Types, labels and API hooks for the resource catalog.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, apiRequestWithMeta } from '@/lib/apiClient';

export type ResourceCategory =
  'ai' | 'developer_tools' | 'cloud' | 'database' | 'collaboration' | 'application' | 'other';
export type AccessMechanism = 'vault' | 'gateway' | 'direct';

export const CATEGORY_LABELS: Record<ResourceCategory, string> = {
  ai: 'AI',
  developer_tools: 'Developer tools',
  cloud: 'Cloud',
  database: 'Database',
  collaboration: 'Collaboration',
  application: 'Application services',
  other: 'Other',
};

export const MECHANISM_LABELS: Record<AccessMechanism, string> = {
  vault: 'Credential vault',
  gateway: 'API gateway',
  direct: 'Direct access',
};

export type GatewayProviderId = 'gemini' | 'openai' | 'groq' | 'openrouter';

export const GATEWAY_PROVIDER_OPTIONS: { id: GatewayProviderId; label: string }[] = [
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'groq', label: 'Groq' },
  { id: 'openrouter', label: 'OpenRouter' },
];

export interface GatewaySettings {
  provider: GatewayProviderId;
  allowedModels: string[];
  requestsPerMinute: number;
  dailyRequestLimit: number;
}

export interface Resource {
  id: string;
  name: string;
  description: string;
  category: ResourceCategory;
  provider: string | null;
  mechanism: AccessMechanism;
  permissionLevels: string[];
  maxDurationHours: number;
  requiresApproval: boolean;
  allowedDepartmentIds: string[];
  gateway: GatewaySettings | null;
  direct: { provider: 'github'; owner: string; repo: string } | null;
  /** False until a credential is stored: nobody can be given access yet. */
  ready: boolean;
  credentialRejectedAt: string | null;
  status: 'active' | 'archived';
  myAccess: { grantId: string; status: string; permissionLevel: string; expiresAt: string } | null;
  myOpenRequest: { id: string; status: string; type: 'new' | 'renewal' } | null;
}

export interface ResourceFilters {
  page: number;
  search: string;
  category: ResourceCategory | '';
  status: 'active' | 'archived';
}

export interface ResourceInput {
  name: string;
  description: string;
  category: ResourceCategory;
  provider?: string;
  mechanism: AccessMechanism;
  permissionLevels: string[];
  maxDurationHours: number;
  requiresApproval: boolean;
  allowedDepartmentIds: string[];
  gateway?: Partial<GatewaySettings>;
  direct?: { provider: 'github'; owner: string; repo: string };
}

export const RESOURCE_PAGE_SIZE = 20;

export const useResources = (orgId: string, filters: ResourceFilters) =>
  useQuery({
    queryKey: ['org', orgId, 'resources', filters],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(filters.page),
        pageSize: String(RESOURCE_PAGE_SIZE),
        status: filters.status,
      });
      if (filters.search) params.set('search', filters.search);
      if (filters.category) params.set('category', filters.category);
      const result = await apiRequestWithMeta<Resource[]>(`/orgs/${orgId}/resources?${params}`);
      return { items: result.data, total: result.meta?.total ?? result.data.length };
    },
    placeholderData: keepPreviousData,
    enabled: Boolean(orgId),
  });

export function useResourceMutations(orgId: string) {
  const queryClient = useQueryClient();
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ['org', orgId, 'resources'] });
  return {
    create: useMutation({
      mutationFn: (input: ResourceInput) =>
        apiRequest<Resource>(`/orgs/${orgId}/resources`, { method: 'POST', body: input }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({
        id,
        ...changes
      }: { id: string } & Partial<ResourceInput> & { status?: 'active' | 'archived' }) =>
        apiRequest<Resource>(`/orgs/${orgId}/resources/${id}`, { method: 'PATCH', body: changes }),
      onSuccess: refresh,
    }),
  };
}
