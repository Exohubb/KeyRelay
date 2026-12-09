/**
 * Route guard for pages that need a specific permission. The server enforces access anyway;
 * this gives people who open a page by URL a clear explanation instead of failed requests.
 */
import { Outlet } from 'react-router';
import type { Permission } from '@/features/auth/authApi';
import { EmptyState } from '@/components/ui/StateViews';
import { useCan } from './useWorkspace';

export function RequirePermission({ permission }: { permission: Permission }) {
  const allowed = useCan(permission);
  if (!allowed) {
    return (
      <EmptyState
        title="You do not have access to this page"
        description="Ask a workspace admin if you need it. Your role does not include this area."
      />
    );
  }
  return <Outlet />;
}
