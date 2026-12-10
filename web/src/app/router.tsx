/**
 * Route table. Public: landing page, sign-in, sign-up, invitations. Everything else requires a
 * session.
 */
import { createBrowserRouter, Navigate } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { LoginPage } from '@/features/auth/LoginPage';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { SignupPage } from '@/features/auth/SignupPage';
import { DepartmentsPage } from '@/features/departments/DepartmentsPage';
import { InvitePage } from '@/features/invitations/InvitePage';
import { PeoplePage } from '@/features/members/PeoplePage';
import { ActiveAccessPage } from '@/features/grants/ActiveAccessPage';
import { AuditPage } from '@/features/audit/AuditPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { ApprovalsPage } from '@/features/requests/ApprovalsPage';
import { MyAccessPage } from '@/features/requests/MyAccessPage';
import { ResourcesPage } from '@/features/resources/ResourcesPage';
import { OverviewPage } from '@/features/overview/OverviewPage';
import { HomeRedirect } from '@/features/workspaces/HomeRedirect';
import { OnboardingPage } from '@/features/workspaces/OnboardingPage';
import { RequirePermission } from '@/features/workspaces/RequirePermission';

export const router = createBrowserRouter([
  {
    path: '/',
    HydrateFallback: () => null,
    // Loaded on demand so signed-in users never download the marketing page.
    lazy: async () => ({
      Component: (await import('@/features/landing/LandingPage')).LandingPage,
    }),
  },
  { path: '/login', element: <LoginPage /> },
  { path: '/signup', element: <SignupPage /> },
  { path: '/invite/:token', element: <InvitePage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/home', element: <HomeRedirect /> },
      { path: '/onboarding', element: <OnboardingPage /> },
      {
        path: '/w/:orgId',
        element: <AppShell />,
        children: [
          { index: true, element: <OverviewPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
          {
            element: <RequirePermission permission="audit:read" />,
            children: [{ path: 'audit', element: <AuditPage /> }],
          },
          {
            element: <RequirePermission permission="resources:read" />,
            children: [{ path: 'resources', element: <ResourcesPage /> }],
          },
          {
            element: <RequirePermission permission="requests:create" />,
            children: [{ path: 'my-access', element: <MyAccessPage /> }],
          },
          {
            // Anyone who uses access sees their own usage; admins and managers see their people's.
            element: <RequirePermission anyOf={['requests:create', 'analytics:read']} />,
            children: [
              {
                path: 'usage',
                // Loaded on demand: the chart library is large and most visits never need it.
                lazy: async () => ({
                  Component: (await import('@/features/usage/UsagePage')).UsagePage,
                }),
              },
            ],
          },
          {
            element: <RequirePermission permission="requests:review" />,
            children: [{ path: 'approvals', element: <ApprovalsPage /> }],
          },
          {
            element: <RequirePermission permission="grants:manage" />,
            children: [{ path: 'active-access', element: <ActiveAccessPage /> }],
          },
          {
            element: <RequirePermission permission="members:read" />,
            children: [{ path: 'people', element: <PeoplePage /> }],
          },
          {
            element: <RequirePermission permission="departments:manage" />,
            children: [{ path: 'departments', element: <DepartmentsPage /> }],
          },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
