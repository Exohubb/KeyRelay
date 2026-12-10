/**
 * Opening section: the promise, two ways in, and the diagram that shows the idea at a glance.
 */
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { Reveal } from './Reveal';
import { RelayDiagram } from './RelayDiagram';

export function Hero() {
  return (
    <section
      id="top"
      aria-labelledby="hero-title"
      className="mx-auto max-w-6xl px-5 pt-14 pb-20 sm:px-8 md:pt-24 md:pb-28"
    >
      <div className="grid items-center gap-14 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
        <div>
          <Reveal>
            <p className="mb-6 font-mono text-xs tracking-wide text-ink-muted uppercase">
              Access management for engineering teams
            </p>
          </Reveal>
          <Reveal delay={80}>
            <h1
              id="hero-title"
              className="text-[2.75rem] leading-[1.02] font-semibold tracking-[-0.035em] text-balance sm:text-6xl lg:text-[4.25rem]"
            >
              Grant access,
              <br />
              not <span className="kr-strike">secrets</span>.
            </h1>
          </Reveal>
          <Reveal delay={160}>
            <p className="mt-7 max-w-xl text-lg leading-relaxed text-ink-muted">
              People ask. A manager decides. KeyRelay delivers exactly that access, for exactly that
              long, and keeps a record. The company's real keys never leave the server.
            </p>
          </Reveal>
          <Reveal delay={240} className="mt-9 flex flex-wrap items-center gap-3">
            <Link
              to="/signup"
              className="group inline-flex h-11 items-center gap-2 rounded-control bg-accent px-5 font-medium text-accent-ink transition-colors hover:bg-accent-hover"
            >
              Create a workspace
              <ArrowRight
                className="size-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>
            <a
              href="#how"
              className="inline-flex h-11 items-center rounded-control border border-border-strong px-5 font-medium transition-colors hover:bg-subtle"
            >
              See how it works
            </a>
          </Reveal>
          <Reveal delay={320}>
            <ul
              className="mt-10 flex flex-wrap gap-x-5 gap-y-2 font-mono text-xs text-ink-muted"
              aria-label="Ways access is delivered"
            >
              <li>API gateway</li>
              <li aria-hidden>/</li>
              <li>GitHub</li>
              <li aria-hidden>/</li>
              <li>Credential vault</li>
            </ul>
          </Reveal>
        </div>
        <Reveal delay={200}>
          <RelayDiagram />
        </Reveal>
      </div>
    </section>
  );
}
