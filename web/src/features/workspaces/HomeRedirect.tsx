/**
 * Sends signed-in users to their last used workspace, or to onboarding if they have none.
 */
import { Navigate } from 'react-router';
import { useSession } from '@/features/auth/useSession';

const LAST_WORKSPACE_KEY = 'keyrelay-last-workspace';

export const rememberWorkspace = (organizationId: string) =>
  localStorage.setItem(LAST_WORKSPACE_KEY, organizationId);

export function HomeRedirect() {
  const { data: session } = useSession();
  const workspaces = session?.workspaces ?? [];
  const last = localStorage.getItem(LAST_WORKSPACE_KEY);
  const target = workspaces.find((workspace) => workspace.organizationId === last) ?? workspaces[0];
  return <Navigate to={target ? `/w/${target.organizationId}` : '/onboarding'} replace />;
}
