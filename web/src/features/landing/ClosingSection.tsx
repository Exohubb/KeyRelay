/**
 * Closing call to action and footer.
 */
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { LogoMark } from '@/components/ui/Logo';
import { Reveal } from './Reveal';
import { REPO_URL } from './sections';

export function ClosingSection() {
  return (
    <section aria-labelledby="closing-title" className="border-t border-border">
      <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8 md:py-36">
        <Reveal>
          <h2
            id="closing-title"
            className="max-w-4xl text-4xl leading-[1.04] font-semibold tracking-[-0.03em] text-balance md:text-6xl"
          >
            Stop pasting keys into chat.
          </h2>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-muted">
            Create a workspace, invite your first teammate, and give them access that ends on its
            own.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link
              to="/signup"
              className="group inline-flex h-12 items-center gap-2 rounded-control bg-accent px-6 font-medium text-accent-ink transition-colors hover:bg-accent-hover"
            >
              Create a workspace
              <ArrowRight
                className="size-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>
            <Link
              to="/login"
              className="inline-flex h-12 items-center rounded-control border border-border-strong px-6 font-medium transition-colors hover:bg-subtle"
            >
              Sign in
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function LandingFooter() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-[13px] text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex items-center gap-2.5">
          <LogoMark className="size-5" />
          <span>
            <span className="font-semibold text-ink">KeyRelay</span> · Grant access, not secrets.
          </span>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          <a href={REPO_URL} className="hover:text-ink">
            GitHub
          </a>
          <a href={`${REPO_URL}/tree/main/docs`} className="hover:text-ink">
            Documentation
          </a>
          <Link to="/login" className="hover:text-ink">
            Sign in
          </Link>
        </nav>
        <p>Built as a technical assessment for Frigga Cloud Labs.</p>
      </div>
    </footer>
  );
}
