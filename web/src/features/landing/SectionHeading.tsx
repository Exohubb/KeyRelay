/**
 * Shared section opener: a numbered mono label, a large headline and a short lead.
 */
import type { ReactNode } from 'react';
import { Reveal } from './Reveal';

export function SectionHeading({
  number,
  label,
  title,
  children,
}: {
  number: string;
  label: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Reveal className="mb-12 max-w-3xl md:mb-16">
      <p className="mb-5 flex items-center gap-3 font-mono text-xs tracking-wide text-ink-muted uppercase">
        <span className="text-accent">{number}</span>
        <span aria-hidden className="h-px w-8 bg-border-strong" />
        <span>{label}</span>
      </p>
      <h2 className="text-3xl leading-[1.08] font-semibold tracking-tight text-balance md:text-5xl">
        {title}
      </h2>
      {children && (
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-muted md:text-lg">
          {children}
        </p>
      )}
    </Reveal>
  );
}
