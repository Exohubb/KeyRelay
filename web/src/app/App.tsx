/**
 * Root component: data provider, router and toast notifications.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { useTheme } from '@/lib/useTheme';
import { router } from './router';

export function App() {
  const { theme } = useTheme();
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000 } } }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster
        theme={theme}
        position="bottom-right"
        toastOptions={{
          style: {
            background: 'var(--kr-surface)',
            color: 'var(--kr-ink)',
            border: '1px solid var(--kr-border)',
          },
        }}
      />
    </QueryClientProvider>
  );
}
