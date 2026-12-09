/**
 * Notifications page: what happened that concerns you (decisions, questions, access starting or ending).
 */
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/StateViews';
import { useWorkspace } from '@/features/workspaces/useWorkspace';
import { cn } from '@/lib/cn';
import { formatRelative } from '@/lib/format';
import { useMarkRead, useNotifications } from './notificationsApi';

export function NotificationsPage() {
  const workspace = useWorkspace();
  const navigate = useNavigate();
  const orgId = workspace?.organizationId ?? '';
  const { data, error, isPending, refetch } = useNotifications(orgId);
  const markRead = useMarkRead(orgId);
  if (!workspace) return null;

  const unread = data?.filter((item) => !item.read).length ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Notifications</h1>
          <p className="text-ink-muted">Updates about your requests and access.</p>
        </div>
        <Button
          disabled={unread === 0}
          loading={markRead.isPending}
          onClick={() => markRead.mutate(undefined)}
        >
          Mark all as read
        </Button>
      </header>

      <section aria-label="Notifications" className="rounded-panel border border-border bg-surface">
        {isPending ? (
          <TableSkeleton />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : data.length === 0 ? (
          <EmptyState
            title="Nothing yet"
            description="You will see decisions on your requests and warnings before access ends."
          />
        ) : (
          <ul>
            {data.map((item) => (
              <li key={item.id} className="border-b border-border last:border-0">
                <button
                  type="button"
                  className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-subtle"
                  onClick={() => {
                    if (!item.read) markRead.mutate([item.id]);
                    if (item.link) navigate(`/w/${orgId}/${item.link}`);
                  }}
                >
                  <span
                    aria-label={item.read ? 'Read' : 'Unread'}
                    className={cn(
                      'mt-1.5 size-2 shrink-0 rounded-full',
                      item.read ? 'bg-transparent' : 'bg-accent',
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block', !item.read && 'font-medium')}>{item.title}</span>
                    {item.body && (
                      <span className="block truncate text-[13px] text-ink-muted">{item.body}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-[13px] text-ink-muted">
                    {formatRelative(item.createdAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
