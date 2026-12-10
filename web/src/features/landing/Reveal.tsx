/**
 * Fades and lifts its content into place the first time it scrolls into view.
 */
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useInView } from './useInView';

export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const [ref, visible] = useInView<HTMLDivElement>({ once: true, rootMargin: '0px 0px -8% 0px' });
  return (
    <div
      ref={ref}
      data-visible={visible}
      className={cn('kr-reveal', className)}
      style={{ '--delay': `${delay}ms` } as React.CSSProperties}
    >
      {children}
    </div>
  );
}
