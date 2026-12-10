/**
 * The hero illustration of the core idea. A tool holds the employee's virtual key, the gateway checks it
 * on every request, and only the gateway ever touches the company's real key. After a few seconds the
 * example access is revoked and the very next request is refused.
 *
 * It is an illustration, and is labelled as one.
 */
import { Check, Lock, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useInView, useCycle } from './useInView';

/** 0-3: the access is active, then at step 4 it is revoked. */
const PHASES = 6;
const REVOKED_FROM = 4;

function Node({
  title,
  caption,
  children,
  tone = 'plain',
}: {
  title: string;
  caption: string;
  children?: React.ReactNode;
  tone?: 'plain' | 'strong';
}) {
  return (
    <div
      className={cn(
        'rounded-panel border bg-surface p-4',
        tone === 'strong' ? 'border-ink' : 'border-border',
      )}
    >
      <p className="font-mono text-[11px] tracking-wide text-ink-muted uppercase">{title}</p>
      <div className="mt-2.5 min-h-[2.75rem]">{children}</div>
      <p className="mt-3 text-[13px] leading-snug text-ink-muted">{caption}</p>
    </div>
  );
}

function Check1({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-[13px]">
      <span
        className={cn(
          'grid size-4 place-items-center rounded-full',
          ok ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger',
        )}
      >
        {ok ? <Check className="size-3" aria-hidden /> : <X className="size-3" aria-hidden />}
      </span>
      <span className={ok ? '' : 'text-ink-muted line-through'}>{label}</span>
    </li>
  );
}

export function RelayDiagram() {
  const [ref, inView] = useInView<HTMLDivElement>({ threshold: 0.3 });
  const phase = useCycle(PHASES, 1500, inView);
  const revoked = phase >= REVOKED_FROM;

  return (
    <figure ref={ref} className="m-0">
      <div className="rounded-panel border border-border bg-subtle p-4 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3 font-mono text-[11px] tracking-wide text-ink-muted uppercase">
          <span>Example: Elena calls the Gemini API</span>
          <span
            className={cn(
              'rounded-control px-1.5 py-0.5 whitespace-nowrap',
              revoked ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success',
            )}
          >
            {revoked ? 'Access revoked' : 'Access active'}
          </span>
        </div>

        <div className="flex flex-col">
          <Node title="Her code" caption="Holds a key that can be revoked at any time.">
            <p className="font-mono text-[13px] leading-snug break-all">
              Authorization: Bearer
              <br />
              <span
                className={cn(
                  'transition-colors duration-300',
                  revoked ? 'text-ink-faint line-through' : 'text-accent',
                )}
              >
                kr_live_Ab3x…9fQz
              </span>
            </p>
          </Node>

          <div className="flex h-9 justify-center" aria-hidden>
            <div className="kr-line kr-line-v">
              <span className="kr-packet" data-paused={revoked} />
              <span
                className="kr-packet"
                data-paused={revoked}
                style={{ '--delay': '1.2s' } as React.CSSProperties}
              />
            </div>
          </div>

          <Node
            title="KeyRelay gateway"
            caption="Re-checks access on every single request."
            tone="strong"
          >
            <ul className="space-y-1.5" aria-label="Checks on each request">
              <Check1 ok={!revoked} label="Key is valid" />
              <Check1 ok={!revoked} label="Access has not ended" />
              <Check1 ok label="Within the limit" />
            </ul>
          </Node>

          <div className="flex h-9 justify-center" aria-hidden>
            <div className="kr-line kr-line-v">
              <span className="kr-packet" data-tone="ink" data-paused={revoked} />
            </div>
          </div>

          <Node title="Gemini" caption="Only the server holds and sends the company key.">
            <p className="flex items-center gap-2 font-mono text-[13px]">
              <Lock className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
              <span aria-label="Company key, hidden">sk-••••••••••••</span>
            </p>
          </Node>
        </div>

        <p
          role="status"
          className={cn(
            'mt-4 rounded-control border px-3 py-2 font-mono text-[12px] transition-colors duration-300',
            revoked
              ? 'border-danger/40 bg-danger-soft text-danger'
              : 'border-border bg-surface text-ink-muted',
          )}
        >
          {revoked
            ? '403  Your access to this resource was revoked.'
            : '200  POST /gateway/v1/chat/completions'}
        </p>
      </div>
      <figcaption className="mt-3 text-[13px] text-ink-muted">
        The employee never sees the company key, so there is nothing to leak, and ending access
        takes effect on the next request.
      </figcaption>
    </figure>
  );
}
