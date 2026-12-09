/**
 * API calls for creating workspaces (organizations).
 */
import { apiRequest } from '@/lib/apiClient';

export const createWorkspace = (name: string) =>
  apiRequest<{ id: string; name: string; slug: string; role: 'admin' }>('/orgs', {
    method: 'POST',
    body: { name },
  });
