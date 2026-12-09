/**
 * Shows the live state of the API and its database connection.
 * Loading, healthy, degraded and unreachable states are all rendered distinctly.
 */
import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react';
import { ApiError } from '@/lib/apiClient';
import { useApiHealth } from './useApiHealth';

export function ApiStatus() {
  const { data, error, isPending, refetch, isFetching } = useApiHealth();

  if (isPending) {
    return (
      <p className="flex items-center gap-2 text-ink-muted" role="status">
        <LoaderCircle className="size-4 animate-spin" aria-hidden /> Checking API
      </p>
    );
  }

  if (error) {
    const message = error instanceof ApiError ? error.message : 'The API did not respond.';
    return (
      <div role="alert" className="flex items-center gap-3 text-danger">
        <CircleAlert className="size-4 shrink-0" aria-hidden />
        <span>{message}</span>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="rounded-control border border-border-strong px-2 py-1 text-ink hover:bg-subtle disabled:opacity-50"
        >
          Retry
        </button>
      </div>
    );
  }

  const healthy = data.status === 'ok';
  return (
    <p
      role="status"
      className={`flex items-center gap-2 ${healthy ? 'text-success' : 'text-warning'}`}
    >
      {healthy ? (
        <CircleCheck className="size-4" aria-hidden />
      ) : (
        <CircleAlert className="size-4" aria-hidden />
      )}
      {healthy ? 'API and database connected' : 'API running, database unavailable'}
    </p>
  );
}
