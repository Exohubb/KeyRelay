/**
 * Root component. Routing, layouts and feature pages are added here as they are built.
 */
import { Moon, Sun } from 'lucide-react';
import { ApiStatus } from '@/features/system/ApiStatus';
import { useTheme } from '@/lib/useTheme';

export function App() {
  const { theme, toggleTheme } = useTheme();

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-6 px-6">
      <header className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">KeyRelay</h1>
          <p className="text-ink-muted">Grant access, not secrets.</p>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="rounded-control border border-border p-2 text-ink-muted hover:bg-subtle hover:text-ink"
        >
          {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
      </header>
      <section className="rounded-panel border border-border bg-surface p-4">
        <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-faint">
          System status
        </h2>
        <ApiStatus />
      </section>
    </main>
  );
}
