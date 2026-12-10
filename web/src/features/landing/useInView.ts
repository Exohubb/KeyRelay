/**
 * Small viewport hooks for the landing page. They fall back to "visible" where IntersectionObserver
 * is missing, so content is never stuck hidden.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';

/** True while the element is on screen. Pass `once` to stay true after the first time. */
export function useInView<T extends Element>(
  options: { once?: boolean; threshold?: number; rootMargin?: string } = {},
): [RefObject<T | null>, boolean] {
  const { once = false, threshold = 0.15, rootMargin = '0px' } = options;
  const ref = useRef<T | null>(null);
  // Without IntersectionObserver there is nothing to wait for, so start out visible.
  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        setInView(entry.isIntersecting);
        if (entry.isIntersecting && once) observer.disconnect();
      },
      { threshold, rootMargin },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [once, threshold, rootMargin]);

  return [ref, inView];
}

/** True when the visitor asked their system for less motion. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

/**
 * Steps through 0..length-1 on a timer while `running`, then rests on the last step.
 * With reduced motion it simply shows the last (most informative) step and never ticks.
 */
export function useCycle(
  length: number,
  intervalMs: number,
  running: boolean,
  loop = true,
): number {
  const reduced = usePrefersReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!running || reduced) return;
    const timer = setInterval(() => {
      setIndex((current) => (current + 1 >= length ? (loop ? 0 : current) : current + 1));
    }, intervalMs);
    return () => clearInterval(timer);
  }, [length, intervalMs, running, reduced, loop]);

  return reduced ? length - 1 : index;
}
