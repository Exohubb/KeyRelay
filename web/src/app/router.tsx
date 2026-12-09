/**
 * Route table. Public: sign-in, sign-up, invitations. Everything else requires a session.
 */
import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/components/layout/AppShell';
import { LoginPage } from '@/features/auth/LoginPage';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { SignupPage } from '@/features/auth/SignupPage';
import { DepartmentsPage } from '@/features/departments/DepartmentsPage';
import { InvitePage } from '@/features/invitations/InvitePage';
import { PeoplePage } from '@/features/members/PeoplePage';
import { OverviewPage } from '@/features/overview/OverviewPage';
import { HomeRedirect } from '@/features/workspaces/HomeRedirect';
import { OnboardingPage } from '@/features/workspaces/OnboardingPage';
import { RequirePermission } from '@/features/workspaces/RequirePermission';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/signup', element: <SignupPage /> },
  { path: '/invite/:token', element: <InvitePage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <HomeRedirect /> },
      { path: '/onboarding', element: <OnboardingPage /> },
      {
        path: '/w/:orgId',
        element: <AppShell />,
        children: [
          { index: true, element: <OverviewPage /> },
          {
            element: <RequirePermission permission="members:read" />,
            children: [{ path: 'people', element: <PeoplePage /> }],
          },
          { path: 'departments', element: <DepartmentsPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <HomeRedirect /> },
]);
