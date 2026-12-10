/**
 * "Lifecycle": the states an access grant moves through. Local access (gateway, vault) changes state
 * the instant something happens. GitHub access has extra states because it only changes when GitHub
 * confirms it, which is the whole point of showing both.
 */
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { Reveal } from './Reveal';
import { SectionHeading } from './SectionHeading';
import { useCycle, useInView } from './useInView';

interface Stage {
  name: string;
  note: string;
  /** Needs the provider to confirm before the state changes. */
  confirmed?: boolean;
}

const PATHS = {
  local: {
    label: 'Gateway and vault',
    stages: [
      { name: 'Requested', note: 'Waiting for a reviewer' },
      { name: 'Approved', note: 'Level and duration set' },
      { name: 'Active', note: 'Usable immediately' },
      { name: 'Ended', note: 'Expired or revoked, at once' },
    ] as Stage[],
    caption:
      'KeyRelay delivers this access itself, so when it ends it has ended. The next request is refused.',
  },
  github: {
    label: 'GitHub',
    stages: [
      { name: 'Requested', note: 'Waiting for a reviewer' },
      { name: 'Approved', note: 'Invitation about to be sent' },
      { name: 'Waiting for provider', note: 'Person has not accepted yet', confirmed: true },
      { name: 'Active', note: 'GitHub shows a collaborator', confirmed: true },
      { name: 'Removing access', note: 'Time is up, removal under way' },
      { name: 'Removed', note: 'GitHub shows them gone', confirmed: true },
    ] as Stage[],
    caption:
      'Some states only change after GitHub confirms them. Until then the grant says what is really happening, and never claims access ended while it still exists.',
  },
} as const;

type PathId = keyof typeof PATHS;

export function LifecycleSection() {
  const [path, setPath] = useState<PathId>('github');
  const [ref, inView] = useInView<HTMLDivElement>({ threshold: 0.3 });
  const { stages, caption } = PATHS[path];
  const current = useCycle(stages.length, 1300, inView);

  return (
    <section
      id="lifecycle"
      aria-labelledby="lifecycle-title"
      className="border-t border-border bg-subtle"
    >
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 md:py-28">
        <SectionHeading
          number="04"
          label="Lifecycle"
          title={<span id="lifecycle-title">Access has a lifespan.</span>}
        >
          Every grant has an end date. The server enforces it on each request, so a busy or stopped
          background job can never extend anyone's access.
        </SectionHeading>

        <Reveal>
          <fieldset className="mb-10">
            <legend className="sr-only">Choose which kind of access to follow</legend>
            <div className="inline-flex rounded-control border border-border-strong bg-surface p-1">
              {(Object.keys(PATHS) as PathId[]).map((id) => (
                <label
                  key={id}
                  className={cn(
                    'cursor-pointer rounded-[5px] px-4 py-2 text-[13px] font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent sm:px-6',
                    path === id ? 'bg-ink text-canvas' : 'text-ink-muted hover:text-ink',
                  )}
                >
                  <input
                    type="radio"
                    name="lifecycle-path"
                    value={id}
                    checked={path === id}
                    onChange={() => setPath(id)}
                    className="sr-only"
                  />
                  {PATHS[id].label}
                </label>
              ))}
            </div>
          </fieldset>

          <div ref={ref}>
            <ol
              key={path}
              className="grid gap-0 md:grid-flow-col md:auto-cols-fr"
              aria-label={`States of ${PATHS[path].label} access`}
            >
              {stages.map((stage, index) => {
                const reached = index <= current;
                const here = index === current;
                return (
                  <li
                    key={stage.name}
                    className="relative flex gap-4 pb-8 md:block md:pr-4 md:pb-0"
                  >
                    <div className="relative flex shrink-0 flex-col items-center md:mb-5 md:flex-row">
                      <span
                        className={cn(
                          'relative z-10 grid size-5 place-items-center rounded-full border-2 bg-subtle transition-colors duration-500',
                          reached ? 'border-accent' : 'border-border-strong',
                        )}
                      >
                        <span
                          className={cn(
                            'size-2 rounded-full transition-colors duration-500',
                            reached ? 'bg-accent' : 'bg-transparent',
                            here && stage.confirmed && 'kr-pulse',
                          )}
                        />
                      </span>
                      {index < stages.length - 1 && (
                        <span
                          aria-hidden
                          className="absolute top-5 left-[9px] h-[calc(100%+2rem)] w-0.5 bg-border-strong md:top-[9px] md:left-5 md:h-0.5 md:w-[calc(100%+1rem)]"
                        >
                          <span
                            className="absolute inset-0 origin-top bg-accent transition-transform duration-700 md:origin-left"
                            style={{
                              transform:
                                index < current
                                  ? 'scale(1)'
                                  : index === current
                                    ? 'scale(0)'
                                    : 'scale(0)',
                            }}
                          />
                        </span>
                      )}
                    </div>
                    <div>
                      <p
                        className={cn(
                          'font-mono text-[13px] font-medium transition-colors duration-500',
                          reached ? 'text-ink' : 'text-ink-muted',
                        )}
                      >
                        {stage.name}
                      </p>
                      <p className="mt-1 text-[13px] leading-snug text-ink-muted">{stage.note}</p>
                      {stage.confirmed && (
                        <p className="mt-2 inline-block rounded-control bg-surface px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-accent uppercase">
                          Provider confirms
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          <p
            className="mt-10 max-w-2xl border-l-2 border-accent pl-4 leading-relaxed"
            aria-live="polite"
          >
            {caption}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
