/**
 * Centered layout used by sign-in, sign-up and invitation pages.
 */
import type { ReactNode } from 'react';
import { LogoMark } from '@/components/ui/Logo';

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-5 py-10">
      <div className="flex items-center gap-2">
        <LogoMark />
        <span className="text-base font-semibold tracking-tight">KeyRelay</span>
      </div>
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-ink-muted">{subtitle}</p>}
      </div>
      {children}
    </main>
  );
}
