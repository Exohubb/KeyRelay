/**
 * Account menu: identity, theme toggle and sign out.
 */
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut, Moon, Sun } from 'lucide-react';
import { toast } from 'sonner';
import { signOut } from '@/features/auth/authApi';
import { SESSION_KEY } from '@/features/auth/useSession';
import { errorMessage } from '@/lib/formErrors';
import { useTheme } from '@/lib/useTheme';
import { menuContentClasses, menuItemClasses } from './menuStyles';

export function UserMenu({ name, email }: { name: string; email: string }) {
  const queryClient = useQueryClient();
  const { theme, toggleTheme } = useTheme();

  const handleSignOut = async () => {
    try {
      await signOut();
      queryClient.clear();
      queryClient.setQueryData(SESSION_KEY, null);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left hover:bg-border/60">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent">
          {name.charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{name}</span>
          <span className="block truncate text-xs text-ink-muted">{email}</span>
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          side="top"
          sideOffset={4}
          className={menuContentClasses}
        >
          <DropdownMenu.Item className={menuItemClasses} onSelect={toggleTheme}>
            {theme === 'dark' ? (
              <Sun className="size-4" aria-hidden />
            ) : (
              <Moon className="size-4" aria-hidden />
            )}
            {theme === 'dark' ? 'Light theme' : 'Dark theme'}
          </DropdownMenu.Item>
          <DropdownMenu.Item className={menuItemClasses} onSelect={() => void handleSignOut()}>
            <LogOut className="size-4" aria-hidden /> Sign out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
