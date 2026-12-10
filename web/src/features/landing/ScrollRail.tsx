/**
 * The "relay track": a thin line down the left edge that fills as you read, with one station per
 * section. It doubles as navigation, and only appears on wide screens where there is room for it.
 */
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { SECTIONS, type SectionId } from './sections';

export function ScrollRail() {
  const [progress, setProgress] = useState(0);
  const [active, setActive] = useState<SectionId>('top');

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(scrollable > 0 ? Math.min(1, window.scrollY / scrollable) : 0);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id as SectionId);
        }
      },
      { rootMargin: '-40% 0px -55% 0px' },
    );
    for (const section of SECTIONS) {
      const element = document.getElementById(section.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);

  return (
    <nav
      aria-label="Reading progress"
      className="pointer-events-none fixed top-0 bottom-0 left-5 z-20 hidden min-[1240px]:block"
    >
      <div className="relative mx-auto h-full w-px bg-border">
        <div
          className="absolute top-0 left-0 w-px bg-accent"
          style={{ height: `${progress * 100}%` }}
        />
      </div>
      <ul className="pointer-events-auto absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col gap-7 py-3">
        {SECTIONS.map((section) => (
          <li key={section.id} className="group relative flex items-center justify-center">
            <a
              href={`#${section.id}`}
              aria-label={section.label}
              aria-current={active === section.id ? 'true' : undefined}
              className="block rounded-full p-1.5"
            >
              <span
                className={cn(
                  'block size-2 rounded-full border transition-all duration-300',
                  active === section.id
                    ? 'scale-125 border-accent bg-accent'
                    : 'border-border-strong bg-canvas group-hover:border-ink-muted',
                )}
              />
            </a>
            <span className="pointer-events-none absolute left-7 rounded-control bg-ink px-2 py-1 font-mono text-[11px] whitespace-nowrap text-canvas opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
              {section.label}
            </span>
          </li>
        ))}
      </ul>
    </nav>
  );
}
