/**
 * KeyRelay mark: a key ring with a shaft handing off to a second notch.
 */
import { cn } from '@/lib/cn';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn('size-6', className)} role="img" aria-label="KeyRelay">
      <rect width="24" height="24" rx="6" className="fill-accent" />
      <circle cx="9" cy="12" r="3.25" fill="none" strokeWidth="2" className="stroke-accent-ink" />
      <path
        d="M12.25 12H19M16.5 12v2.5M19 12v2.5"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        className="stroke-accent-ink"
      />
    </svg>
  );
}
