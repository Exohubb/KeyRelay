/**
 * Top bar: the logo, section links, theme toggle and the two entry points into the app.
 * The bar gets a hairline once the page scrolls, and collapses into a menu on small screens.
 */
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { LogoMark } from '@/components/ui/Logo';
import { cn } from '@/lib/cn';
import { useTheme } from '@/lib/useTheme';
import { SECTIONS } from './sections';

const LINKS = SECTIONS.filter((section) => section.id !== 'top');

export function LandingNav() {
  const { theme, toggleTheme } = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={cn(
        'sticky top-0 z-30 bg-canvas transition-[border-color] duration-300',
        scrolled || open ? 'border-b border-border' : 'border-b border-transparent',
      )}
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-5 sm:px-8">
        <a
          href="#top"
          className="flex items-center gap-2 rounded-control"
          aria-label="KeyRelay, back to the top"
        >
          <LogoMark className="size-6" />
          <span className="text-[15px] font-semibold tracking-tight">KeyRelay</span>
        </a>

        <nav aria-label="Page sections" className="ml-4 hidden items-center gap-1 md:flex">
          {LINKS.map((link) => (
            <a
              key={link.id}
              href={`#${link.id}`}
              className="rounded-control px-2.5 py-1.5 text-[13px] text-ink-muted transition-colors hover:text-ink"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="rounded-control p-2 text-ink-muted hover:bg-subtle hover:text-ink"
          >
            {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <Link
            to="/login"
            className="hidden rounded-control px-3 py-1.5 text-[13px] font-medium text-ink-muted hover:text-ink sm:block"
          >
            Sign in
          </Link>
          <Link
            to="/signup"
            className="hidden h-8 items-center rounded-control bg-ink px-3 text-[13px] font-medium text-canvas transition-opacity hover:opacity-85 sm:inline-flex"
          >
            Get started
          </Link>
          <button
            type="button"
            className="rounded-control p-2 text-ink-muted hover:bg-subtle md:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>

      {open && (
        <nav
          id="mobile-menu"
          aria-label="Page sections"
          className="border-t border-border bg-canvas px-5 pb-4 md:hidden"
        >
          <ul className="flex flex-col py-2">
            {LINKS.map((link) => (
              <li key={link.id}>
                <a
                  href={`#${link.id}`}
                  onClick={() => setOpen(false)}
                  className="block py-2.5 text-[15px]"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="flex gap-2 pt-2">
            <Link
              to="/login"
              className="flex h-10 flex-1 items-center justify-center rounded-control border border-border-strong font-medium"
            >
              Sign in
            </Link>
            <Link
              to="/signup"
              className="flex h-10 flex-1 items-center justify-center rounded-control bg-ink font-medium text-canvas"
            >
              Get started
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
