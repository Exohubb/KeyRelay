/**
 * "Security": six properties the product really has, each worded to match what the tests and docs
 * establish, followed by an honest note about what has and has not been verified against real services.
 */
import { ArrowUpRight } from 'lucide-react';
import { Reveal } from './Reveal';
import { SectionHeading } from './SectionHeading';
import { REPO_URL } from './sections';

const FACTS = [
  {
    tag: 'AES-256-GCM',
    title: 'Stored secrets are encrypted and tied to their record',
    text: 'Each value gets its own random IV, and is bound to the organization, resource and version it belongs to. Copy one to another record and it will not decrypt.',
  },
  {
    tag: 'SHA-256',
    title: 'Virtual keys are stored only as hashes',
    text: 'A key is shown once, when it is created. After that, even an admin with database access sees a hash and a short hint.',
  },
  {
    tag: 'Every request',
    title: 'Revocation and expiry do not wait for a job',
    text: "The gateway re-checks the key, the grant, the person's membership and the resource on each call. Offboarded, expired, revoked: refused on the next one.",
  },
  {
    tag: 'Append-only',
    title: 'The audit log can be added to, not rewritten',
    text: 'Who did what, to what, and when, including actions the system took by itself. The application has no way to edit or delete an entry.',
  },
  {
    tag: 'Fails closed',
    title: 'If the limiter is down, the gateway stops',
    text: 'It refuses requests instead of letting usage run unlimited, and says so clearly.',
  },
  {
    tag: 'No prompts kept',
    title: 'Usage records hold metadata, not content',
    text: 'Route, model, status, duration and token counts. Never what was asked or answered.',
  },
] as const;

export function SecuritySection() {
  return (
    <section
      id="security"
      aria-labelledby="security-title"
      className="border-t border-border bg-subtle"
    >
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 md:py-28">
        <SectionHeading
          number="06"
          label="Security"
          title={<span id="security-title">Claims you can check.</span>}
        >
          Each of these has a test behind it, and the tests were run with the protection removed to
          prove they can fail.
        </SectionHeading>

        <div className="grid gap-x-14 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
          {FACTS.map((fact, index) => (
            <Reveal key={fact.title} delay={(index % 3) * 80}>
              <article className="border-t border-border-strong pt-4">
                <p className="mb-3 font-mono text-[11px] tracking-wide text-accent uppercase">
                  {fact.tag}
                </p>
                <h3 className="mb-2 leading-snug font-semibold tracking-tight">{fact.title}</h3>
                <p className="text-[14.5px] leading-relaxed text-ink-muted">{fact.text}</p>
              </article>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-16">
          <div className="grid gap-8 rounded-panel border border-border-strong bg-surface p-6 md:grid-cols-[1.2fr_1fr] md:p-8">
            <div>
              <h3 className="text-xl font-semibold tracking-tight">Built to be inspected</h3>
              <p className="mt-3 leading-relaxed text-ink-muted">
                The code, the tests and the documents are public. What was checked against the real
                services: Gemini and Redis, live. GitHub access is tested against a simulator that
                follows GitHub's documented behavior, and has not yet been run against the real
                GitHub API. The documents say so too.
              </p>
            </div>
            <ul className="flex flex-col justify-center gap-3 text-[14px] font-medium">
              <li>
                <a
                  href={REPO_URL}
                  className="group inline-flex items-center gap-1.5 hover:text-accent"
                >
                  Source code on GitHub{' '}
                  <ArrowUpRight
                    className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden
                  />
                </a>
              </li>
              <li>
                <a
                  href={`${REPO_URL}/blob/main/docs/security.md`}
                  className="group inline-flex items-center gap-1.5 hover:text-accent"
                >
                  Security notes and what is not covered{' '}
                  <ArrowUpRight
                    className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden
                  />
                </a>
              </li>
              <li>
                <a
                  href={`${REPO_URL}/blob/main/docs/known-limitations.md`}
                  className="group inline-flex items-center gap-1.5 hover:text-accent"
                >
                  Known limitations{' '}
                  <ArrowUpRight
                    className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden
                  />
                </a>
              </li>
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
