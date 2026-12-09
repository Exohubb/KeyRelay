/**
 * Resolves the active workspace from the URL and exposes the signed-in user's permissions in it.
 * Permissions come from the server, so the UI hides actions without duplicating access rules.
 */
import { useParams } from 'react-router';
import type { Permission, Workspace } from '@/features/auth/authApi';
import { useSession } from '@/features/auth/useSession';

export function useWorkspace(): Workspace | undefined {
  const { orgId } = useParams();
  const { data: session } = useSession();
  return session?.workspaces.find((workspace) => workspace.organizationId === orgId);
}

export function useCan(permission: Permission): boolean {
  return useWorkspace()?.permissions.includes(permission) ?? false;
}
