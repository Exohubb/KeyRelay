/**
 * One small animation per delivery mechanism. Each shows behavior the product really has, and rests on
 * its most informative frame when the visitor prefers reduced motion.
 */
import { Check, Eye } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useCycle, useInView } from './useInView';

const GATEWAY_LOG = [
  { code: '200', text: 'POST chat/completions', tone: 'success' },
  { code: '200', text: 'POST chat/completions · streamed', tone: 'success' },
  { code: '429', text: 'Over 20 requests this minute', tone: 'warning' },
  { code: '403', text: "Model not on this resource's allowlist", tone: 'danger' },
  { code: '200', text: 'GET models', tone: 'success' },
  { code: '403', text: 'Your access to this resource was revoked.', tone: 'danger' },
] as const;

const TONES = { success: 'text-success', warning: 'text-warning', danger: 'text-danger' };

export function GatewayVisual() {
  return (
    <div className="rounded-panel border border-border bg-surface p-4 font-mono text-[12px]">
      <p className="mb-3 text-[11px] tracking-wide text-ink-muted uppercase">
        What the gateway decides, request by request
      </p>
      <ul className="space-y-2" aria-label="Example gateway responses">
        {GATEWAY_LOG.map((line, index) => (
          <li
            key={line.text}
            className="kr-log-line flex gap-3"
            style={{ '--i': index } as React.CSSProperties}
          >
            <span className={cn('w-7 shrink-0 font-semibold', TONES[line.tone])}>{line.code}</span>
            <span className="text-ink-muted">{line.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const GITHUB_STEPS = [
  { label: 'Request approved', note: 'Grant starts as waiting, not active' },
  { label: 'Invitation sent to @elena-dev', note: 'GitHub emails the invitation' },
  { label: 'Waiting for the invitation to be accepted', note: 'Still not active' },
  { label: 'Active', note: 'GitHub shows her as a collaborator' },
  { label: 'Access ends: removing', note: 'Shown as "removing access"' },
  { label: 'Removed', note: 'Only after GitHub confirms she is gone' },
] as const;

export function GithubVisual() {
  const [ref, inView] = useInView<HTMLDivElement>({ threshold: 0.4 });
  const step = useCycle(GITHUB_STEPS.length, 1500, inView);

  return (
    <div ref={ref} className="rounded-panel border border-border bg-surface p-4">
      <p className="mb-3 font-mono text-[11px] tracking-wide text-ink-muted uppercase">
        A GitHub grant, honestly tracked
      </p>
      <ol className="space-y-0">
        {GITHUB_STEPS.map((item, index) => {
          const done = index < step;
          const current = index === step;
          const waiting = current && (index === 2 || index === 4);
          return (
            <li key={item.label} className="relative flex gap-3 pb-4 last:pb-0">
              {index < GITHUB_STEPS.length - 1 && (
                <span
                  aria-hidden
                  className={cn(
                    'absolute top-5 left-[9px] h-[calc(100%-1rem)] w-px',
                    done ? 'bg-accent' : 'bg-border',
                  )}
                />
              )}
              <span
                className={cn(
                  'relative z-10 mt-0.5 grid size-[19px] shrink-0 place-items-center rounded-full border transition-colors duration-300',
                  done
                    ? 'border-accent bg-accent text-accent-ink'
                    : current
                      ? 'border-accent bg-surface'
                      : 'border-border-strong bg-surface',
                )}
              >
                {done ? (
                  <Check className="size-3" aria-hidden />
                ) : current ? (
                  <span className={cn('size-1.5 rounded-full bg-accent', waiting && 'kr-pulse')} />
                ) : null}
              </span>
              <div
                className={cn('transition-opacity duration-300', index > step ? 'opacity-45' : '')}
              >
                <p className="text-[13px] font-medium">{item.label}</p>
                <p className="text-[12px] text-ink-muted">{item.note}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function VaultVisual() {
  return (
    <div className="rounded-panel border border-border bg-surface p-4">
      <p className="mb-3 font-mono text-[11px] tracking-wide text-ink-muted uppercase">
        A viewing that hides itself
      </p>
      <div className="flex items-center gap-4 rounded-control border border-border bg-subtle p-3">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[12.5px] break-all">
            postgres://readonly:••••••••@db.internal/app
          </p>
          <p className="mt-1 text-[12px] text-ink-muted">
            Viewing is recorded with your name and the time.
          </p>
        </div>
        <svg
          viewBox="0 0 36 36"
          className="size-11 shrink-0 -rotate-90"
          role="img"
          aria-label="Countdown until the secret is hidden"
        >
          <circle
            cx="18"
            cy="18"
            r="15.9"
            fill="none"
            stroke="var(--kr-border-strong)"
            strokeWidth="2.5"
          />
          <circle
            cx="18"
            cy="18"
            r="15.9"
            fill="none"
            stroke="var(--kr-accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
            pathLength="100"
            className="kr-ring"
          />
        </svg>
      </div>
      <div className="mt-3 flex items-center gap-2 text-[12px] text-ink-muted">
        <Eye className="size-3.5" aria-hidden /> Hidden again after 30 seconds
      </div>
      <p className="mt-3 rounded-control bg-warning-soft px-3 py-2 text-[12.5px] text-warning">
        Revoking stops further viewing. A secret someone already copied stays valid until it is
        rotated at the provider, and KeyRelay says so.
      </p>
    </div>
  );
}
