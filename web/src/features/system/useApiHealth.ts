/**
 * Queries the API health endpoint so the UI can show real connectivity state.
 */
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/apiClient';

interface HealthResponse {
  status: 'ok' | 'degraded';
  database: boolean;
}

export function useApiHealth() {
  return useQuery({
    queryKey: ['system', 'health'],
    queryFn: () => apiRequest<HealthResponse>('/health'),
    retry: false,
    refetchInterval: 30_000,
  });
}
