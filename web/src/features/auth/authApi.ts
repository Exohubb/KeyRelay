/**
 * API calls and types for authentication and the current session.
 */
import { ApiError, apiRequest, setCsrfToken } from '@/lib/apiClient';

export type Role = 'admin' | 'manager' | 'employee';
export type Permission =
  | 'members:read'
  | 'members:manage'
  | 'invitations:manage'
  | 'departments:read'
  | 'departments:manage'
  | 'resources:read'
  | 'resources:manage'
  | 'requests:create'
  | 'requests:review'
  | 'grants:manage'
  | 'audit:read'
  | 'analytics:read';

export interface Workspace {
  organizationId: string;
  name: string;
  slug: string;
  role: Role;
  permissions: Permission[];
}

export interface Session {
  user: { id: string; name: string; email: string; githubUsername: string | null };
  workspaces: Workspace[];
  csrfToken: string;
}

const remember = (session: Session): Session => {
  setCsrfToken(session.csrfToken);
  return session;
};

/** Returns null when nobody is signed in, so callers can treat "signed out" as a normal state. */
export async function fetchSession(): Promise<Session | null> {
  try {
    return remember(await apiRequest<Session>('/auth/me'));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      setCsrfToken(null);
      return null;
    }
    throw error;
  }
}

export const signIn = async (input: { email: string; password: string }) =>
  remember(await apiRequest<Session>('/auth/login', { method: 'POST', body: input }));

export const signUp = async (input: { name: string; email: string; password: string }) =>
  remember(await apiRequest<Session>('/auth/signup', { method: 'POST', body: input }));

export async function signOut(): Promise<void> {
  await apiRequest<void>('/auth/logout', { method: 'POST' });
  setCsrfToken(null);
}
