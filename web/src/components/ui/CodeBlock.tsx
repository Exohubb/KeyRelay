/**
 * A labelled block of code or commands with its own copy button. Lines never wrap, so a command
 * keeps its shape; long lines scroll sideways instead.
 */
import { CopyButton } from './CopyButton';
interface CodeBlockProps {
  /** What the block is, shown above the code. */
  title: string;
  /** Optional one-line explanation under the title. */
  hint?: string;
  value: string;
  /** Names the copy button for screen readers, e.g. "Copy chat command". */
  copyLabel: string;
  /** Lets tests and end-to-end checks find a specific block. */
  testId?: string;
}
export function CodeBlock({ title, hint, value, copyLabel, testId }: CodeBlockProps) {
  return (
    <section className="overflow-hidden rounded-control border border-border">
      <header className="flex items-center justify-between gap-3 border-b border-border bg-surface px-3 py-2">
        <div className="min-w-0">
          <h3 className="text-[13px] font-medium">{title}</h3>
          {hint && <p className="text-xs text-ink-muted">{hint}</p>}
        </div>
        <CopyButton value={value} ariaLabel={copyLabel} />
      </header>
      {/* Scrolling code needs to be reachable with a keyboard. */}
      <pre
        tabIndex={0}
        aria-label={title}
        data-testid={testId}
        className="overflow-x-auto bg-subtle p-3 font-mono text-xs leading-relaxed whitespace-pre"
      >
        {value}
      </pre>
    </section>
  );
}
