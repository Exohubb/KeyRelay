/**
 * Session state shared across the app through TanStack Query.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchSession, type Session } from './authApi';

export const SESSION_KEY = ['session'] as const;

export function useSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: fetchSession,
    staleTime: 60_000,
    retry: false,
  });
}

export function useSetSession() {
  const queryClient = useQueryClient();
  return (session: Session | null) => queryClient.setQueryData(SESSION_KEY, session);
}
