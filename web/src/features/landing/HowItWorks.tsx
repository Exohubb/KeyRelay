/**
 * "How it works": four steps from policy to delivery. On wide screens the list scrolls while an
 * illustration beside it stays in view and changes with the step you are reading. On small screens each
 * step shows its own illustration underneath the text.
 */
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { SectionHeading } from './SectionHeading';
import { STEP_MOCKS } from './StepMocks';

const STEPS = [
  {
    who: 'Admin',
    title: 'An admin sets the rules',
    text: 'Add a resource, say which levels exist, how long anyone may hold it, and whether someone has to approve. Limit it to certain departments if you need to.',
  },
  {
    who: 'Employee',
    title: 'Someone asks, with a reason',
    text: 'They pick a level and a duration inside the policy and explain why. The people who can decide are told straight away.',
  },
  {
    who: 'Manager',
    title: 'A manager decides',
    text: 'Approve as asked or with less, ask a question, or reject with a reason. Managers only see their own departments, and nobody can approve their own request.',
  },
  {
    who: 'KeyRelay',
    title: 'Access arrives, then ends',
    text: 'Through the gateway, as a GitHub invitation, or as an audited view. When time runs out or an admin revokes, it stops. Every step lands in the audit log.',
  },
] as const;

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
        }
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    for (const item of items.current) if (item) observer.observe(item);
    return () => observer.disconnect();
  }, []);

  return (
    <section id="how" aria-labelledby="how-title" className="border-t border-border">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 md:py-28">
        <SectionHeading
          number="01"
          label="How it works"
          title={<span id="how-title">From request to revoked, in four steps.</span>}
        >
          Every step is enforced by the server, not only hidden in the interface.
        </SectionHeading>

        <div className="grid gap-12 lg:grid-cols-[1fr_1.05fr] lg:gap-20">
          <ol className="space-y-14 lg:space-y-0">
            {STEPS.map((step, index) => {
              const Mock = STEP_MOCKS[index]!;
              return (
                <li
                  key={step.title}
                  ref={(element) => {
                    items.current[index] = element;
                  }}
                  data-index={index}
                  className="lg:flex lg:min-h-[58vh] lg:items-center"
                >
                  <div>
                    <p className="mb-3 flex items-center gap-3 font-mono text-xs tracking-wide uppercase">
                      <span
                        className={cn(
                          'grid size-6 place-items-center rounded-full border text-[11px]',
                          active === index
                            ? 'border-accent bg-accent text-accent-ink'
                            : 'border-border-strong text-ink-muted',
                        )}
                      >
                        {index + 1}
                      </span>
                      <span className="text-ink-muted">{step.who}</span>
                    </p>
                    <h3
                      className={cn(
                        'text-2xl font-semibold tracking-tight text-balance transition-colors duration-500 md:text-3xl',
                        active === index ? 'text-ink' : 'text-ink lg:text-ink-muted',
                      )}
                    >
                      {step.title}
                    </h3>
                    <p className="mt-3 max-w-md leading-relaxed text-ink-muted">{step.text}</p>
                    <div className="mt-6 lg:hidden">
                      <Mock />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="hidden lg:block" aria-hidden>
            <div className="sticky top-28">
              <div className="relative h-[27rem]">
                {STEP_MOCKS.map((Mock, index) => (
                  <div
                    key={index}
                    className="kr-stage-panel absolute inset-0"
                    style={{
                      opacity: active === index ? 1 : 0,
                      transform: active === index ? 'none' : 'translateY(10px)',
                      pointerEvents: 'none',
                    }}
                  >
                    <Mock />
                  </div>
                ))}
              </div>
              <div className="mt-4 flex gap-1.5">
                {STEPS.map((step, index) => (
                  <span
                    key={step.title}
                    className={cn(
                      'h-0.5 flex-1 rounded-full transition-colors duration-500',
                      index <= active ? 'bg-accent' : 'bg-border',
                    )}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
