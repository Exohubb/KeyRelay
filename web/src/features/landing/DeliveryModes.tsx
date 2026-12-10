/**
 * "Ways to deliver": a tab per mechanism, with what the person gets, how it ends, and the honest
 * caveat for each. Built as an ARIA tab set with arrow-key support.
 */
import { useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { GatewayVisual, GithubVisual, VaultVisual } from './DeliveryVisuals';
import { SectionHeading } from './SectionHeading';
import { Reveal } from './Reveal';

const MODES = [
  {
    id: 'gateway',
    tab: 'API gateway',
    for: 'AI providers: Gemini, OpenAI, Groq, OpenRouter',
    gets: 'Their own key (kr_live_…) that works with any OpenAI-compatible client. Limits per minute and per day, an optional list of allowed models, and usage counted per person.',
    ends: 'The key stops on the very next request, whether time ran out, an admin revoked it, or the person left.',
    note: 'The company key is decrypted only for the single call to the provider, and is never returned to anyone.',
    Visual: GatewayVisual,
  },
  {
    id: 'github',
    tab: 'GitHub',
    for: 'Repositories',
    gets: 'A collaborator invitation to their own GitHub account, at the level you approved: read or write.',
    ends: 'KeyRelay removes them, shows "removing access" until GitHub confirms, and retries if GitHub fails. If it cannot, admins are alerted.',
    note: 'Access only counts as active after they accept the invitation. It is never reported as removed on a hope.',
    Visual: GithubVisual,
  },
  {
    id: 'vault',
    tab: 'Credential vault',
    for: 'Tools that have no way to grant access',
    gets: 'Time-limited viewing of a stored secret. It hides itself after 30 seconds and every view is logged.',
    ends: 'Viewing stops the moment access ends. Secrets are stored encrypted, with a masked preview and a version history.',
    note: 'KeyRelay cannot un-share a secret someone copied. Rotate it at the provider if that matters.',
    Visual: VaultVisual,
  },
] as const;

export function DeliveryModes() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const mode = MODES[active]!;

  const onKeyDown = (event: React.KeyboardEvent) => {
    const keys: Record<string, number> = {
      ArrowRight: 1,
      ArrowDown: 1,
      ArrowLeft: -1,
      ArrowUp: -1,
    };
    const step = keys[event.key];
    if (step === undefined && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? MODES.length - 1
          : (active + (step ?? 0) + MODES.length) % MODES.length;
    setActive(next);
    tabs.current[next]?.focus();
  };

  return (
    <section
      id="delivery"
      aria-labelledby="delivery-title"
      className="border-t border-border bg-subtle"
    >
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 md:py-28">
        <SectionHeading
          number="02"
          label="Ways to deliver"
          title={<span id="delivery-title">One request, three ways to deliver it.</span>}
        >
          KeyRelay uses what each tool genuinely supports, instead of pretending they are all the
          same.
        </SectionHeading>

        <Reveal>
          <div
            role="tablist"
            aria-label="Delivery methods"
            onKeyDown={onKeyDown}
            className="mb-8 inline-flex rounded-control border border-border-strong bg-surface p-1"
          >
            {MODES.map((item, index) => (
              <button
                key={item.id}
                ref={(element) => {
                  tabs.current[index] = element;
                }}
                role="tab"
                id={`tab-${item.id}`}
                type="button"
                aria-selected={active === index}
                aria-controls={`panel-${item.id}`}
                tabIndex={active === index ? 0 : -1}
                onClick={() => setActive(index)}
                className={cn(
                  'rounded-[5px] px-3.5 py-2 text-[13px] font-medium transition-colors sm:px-5',
                  active === index ? 'bg-ink text-canvas' : 'text-ink-muted hover:text-ink',
                )}
              >
                {item.tab}
              </button>
            ))}
          </div>

          <div
            role="tabpanel"
            id={`panel-${mode.id}`}
            aria-labelledby={`tab-${mode.id}`}
            className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:gap-16"
            key={mode.id}
          >
            <dl className="kr-stagger space-y-6">
              {[
                ['Best for', mode.for],
                ['The person gets', mode.gets],
                ['How it ends', mode.ends],
                ['Worth knowing', mode.note],
              ].map(([term, detail], index) => (
                <div
                  key={term}
                  style={{ '--i': index } as React.CSSProperties}
                  className="border-t border-border-strong pt-4"
                >
                  <dt className="mb-1.5 font-mono text-[11px] tracking-wide text-ink-muted uppercase">
                    {term}
                  </dt>
                  <dd className="leading-relaxed">{detail}</dd>
                </div>
              ))}
            </dl>
            <div className="lg:pt-4">
              <mode.Visual />
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
