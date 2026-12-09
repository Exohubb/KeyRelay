/**
 * Dropdown for switching between workspaces the user belongs to.
 */
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { Workspace } from '@/features/auth/authApi';
import { menuContentClasses, menuItemClasses } from './menuStyles';

export function WorkspaceSwitcher({
  current,
  workspaces,
}: {
  current: Workspace;
  workspaces: Workspace[];
}) {
  const navigate = useNavigate();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left hover:bg-border/60">
        <span className="grid size-6 shrink-0 place-items-center rounded-control bg-ink text-xs font-semibold text-canvas">
          {current.name.charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{current.name}</span>
          <span className="block text-xs text-ink-muted capitalize">{current.role}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-ink-faint" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={4} className={menuContentClasses}>
          <DropdownMenu.Label className="px-2 py-1 text-xs text-ink-faint">
            Workspaces
          </DropdownMenu.Label>
          {workspaces.map((workspace) => (
            <DropdownMenu.Item
              key={workspace.organizationId}
              className={menuItemClasses}
              onSelect={() => navigate(`/w/${workspace.organizationId}`)}
            >
              <span className="flex-1 truncate">{workspace.name}</span>
              {workspace.organizationId === current.organizationId && (
                <Check className="size-4" aria-hidden />
              )}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item className={menuItemClasses} onSelect={() => navigate('/onboarding')}>
            <Plus className="size-4" aria-hidden /> New workspace
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
