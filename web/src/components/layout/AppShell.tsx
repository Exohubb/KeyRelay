/**
 * Authenticated application frame: sidebar on desktop, slide-over drawer on small screens.
 * Navigation items are shown only when the user's role allows the page.
 */
import * as RadixDialog from '@radix-ui/react-dialog';
import {
  Building2,
  BarChart3,
  Bell,
  ClipboardCheck,
  KeyRound,
  LayoutDashboard,
  Library,
  Menu,
  ScrollText,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useEffect, type ComponentType } from 'react';
import { NavLink, Navigate, Outlet, useLocation } from 'react-router';
import { LogoMark } from '@/components/ui/Logo';
import { useSession } from '@/features/auth/useSession';
import { useUnreadCount } from '@/features/notifications/notificationsApi';
import { useReviewCount } from '@/features/requests/requestsApi';
import type { Permission } from '@/features/auth/authApi';
import { rememberWorkspace } from '@/features/workspaces/HomeRedirect';
import { useWorkspace } from '@/features/workspaces/useWorkspace';
import { cn } from '@/lib/cn';
import { UserMenu } from './UserMenu';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { useState } from 'react';

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  permission?: Permission;
  /** Shown when the person holds at least one of these. */
  anyOf?: Permission[];
  end?: boolean;
  /** Shows the number of requests waiting for the reviewer. */
  showReviewCount?: boolean;
  /** Shows the number of unread notifications. */
  showUnreadCount?: boolean;
}

const NAV_SECTIONS: { heading?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: 'resources', label: 'Resources', icon: Library, permission: 'resources:read' },
      { to: 'my-access', label: 'My access', icon: KeyRound, permission: 'requests:create' },
      {
        to: 'usage',
        label: 'Usage',
        icon: BarChart3,
        anyOf: ['requests:create', 'analytics:read'],
      },
      { to: 'notifications', label: 'Notifications', icon: Bell, showUnreadCount: true },
    ],
  },
  {
    heading: 'Manage',
    items: [
      {
        to: 'approvals',
        label: 'Approvals',
        icon: ClipboardCheck,
        permission: 'requests:review',
        showReviewCount: true,
      },
      {
        to: 'active-access',
        label: 'Active access',
        icon: ShieldCheck,
        permission: 'grants:manage',
      },
      { to: 'people', label: 'People', icon: Users, permission: 'members:read' },
      {
        to: 'departments',
        label: 'Departments',
        icon: Building2,
        permission: 'departments:manage',
      },
      { to: 'audit', label: 'Audit log', icon: ScrollText, permission: 'audit:read' },
    ],
  },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { data: session } = useSession();
  const workspace = useWorkspace();
  const canReview = workspace?.permissions.includes('requests:review') ?? false;
  const reviewCount = useReviewCount(workspace?.organizationId ?? '', canReview).data?.open ?? 0;
  const unreadCount = useUnreadCount(workspace?.organizationId ?? '').data?.unread ?? 0;
  if (!session || !workspace) return null;

  return (
    <div className="flex h-full flex-col gap-4 p-3">
      <div className="flex items-center gap-2 px-2 pt-1">
        <LogoMark className="size-5" />
        <span className="font-semibold tracking-tight">KeyRelay</span>
      </div>
      <WorkspaceSwitcher current={workspace} workspaces={session.workspaces} />
      <nav aria-label="Main" className="flex flex-col gap-4">
        {NAV_SECTIONS.map((section) => {
          const items = section.items.filter(
            (item) =>
              (!item.permission || workspace.permissions.includes(item.permission)) &&
              (!item.anyOf || item.anyOf.some((p) => workspace.permissions.includes(p))),
          );
          if (items.length === 0) return null;
          return (
            <div key={section.heading ?? 'main'} className="flex flex-col gap-0.5">
              {section.heading && (
                <p className="px-2 pb-1 text-xs font-medium text-ink-faint">{section.heading}</p>
              )}
              {items.map((item) => (
                <NavLink
                  key={item.label}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-control px-2 py-1.5 text-ink-muted hover:bg-border/60 hover:text-ink',
                      isActive && 'bg-border/70 font-medium text-ink',
                    )
                  }
                >
                  <item.icon className="size-4" aria-hidden />
                  {item.label}
                  {item.showUnreadCount && unreadCount > 0 && (
                    <span
                      className="ml-auto rounded-full bg-accent px-1.5 text-xs font-medium text-accent-ink"
                      aria-label={`${unreadCount} unread`}
                    >
                      {unreadCount}
                    </span>
                  )}
                  {item.showReviewCount && reviewCount > 0 && (
                    <span
                      className="ml-auto rounded-full bg-accent px-1.5 text-xs font-medium text-accent-ink"
                      aria-label={`${reviewCount} waiting`}
                    >
                      {reviewCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>
      <div className="mt-auto">
        <UserMenu name={session.user.name} email={session.user.email} />
      </div>
    </div>
  );
}

export function AppShell() {
  const workspace = useWorkspace();
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (workspace) rememberWorkspace(workspace.organizationId);
  }, [workspace]);

  // Opening a workspace the user does not belong to (or an old link) goes back to their own.
  if (!workspace) return <Navigate to="/home" replace />;

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh border-r border-border bg-subtle md:block">
        <SidebarContent />
      </aside>

      <header className="flex items-center gap-3 border-b border-border bg-subtle px-3 py-2 md:hidden">
        <RadixDialog.Root open={drawerOpen} onOpenChange={setDrawerOpen} key={pathname}>
          <RadixDialog.Trigger
            aria-label="Open navigation"
            className="rounded-control p-1.5 text-ink-muted hover:bg-border/60"
          >
            <Menu className="size-5" />
          </RadixDialog.Trigger>
          <RadixDialog.Portal>
            <RadixDialog.Overlay className="kr-overlay fixed inset-0 z-40 bg-black/40" />
            <RadixDialog.Content className="fixed inset-y-0 left-0 z-50 w-64 border-r border-border bg-subtle">
              <RadixDialog.Title className="sr-only">Navigation</RadixDialog.Title>
              <RadixDialog.Description className="sr-only">
                Workspace navigation and account
              </RadixDialog.Description>
              <RadixDialog.Close
                aria-label="Close navigation"
                className="absolute top-3 right-3 rounded-control p-1 text-ink-muted hover:bg-border/60"
              >
                <X className="size-4" />
              </RadixDialog.Close>
              <SidebarContent onNavigate={() => setDrawerOpen(false)} />
            </RadixDialog.Content>
          </RadixDialog.Portal>
        </RadixDialog.Root>
        <span className="truncate font-medium">{workspace.name}</span>
      </header>

      <main className="min-w-0 px-4 py-6 md:px-8 md:py-8">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
