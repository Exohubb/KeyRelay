/**
 * Route guard: shows a loading state while the session is checked, then either renders the
 * protected routes or sends the user to sign in (remembering where they were going).
 */
import { LoaderCircle } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { ErrorState } from '@/components/ui/StateViews';
import { useSession } from './useSession';

export function RequireAuth() {
  const location = useLocation();
  const { data: session, isPending, error, refetch } = useSession();

  if (isPending) {
    return (
      <div className="grid min-h-dvh place-items-center" role="status" aria-label="Loading">
        <LoaderCircle className="size-5 animate-spin text-ink-faint" aria-hidden />
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}
