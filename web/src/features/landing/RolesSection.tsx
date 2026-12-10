/**
 * "Roles": pick a role to see what it can and cannot do, then the full permission table with that
 * role's column highlighted, followed by the rules that apply to everyone.
 */
import { Check, Minus } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { PERMISSION_ROWS, ROLE_DETAILS, ROLE_ORDER, RULES, type RoleId } from './permissionMatrix';
import { Reveal } from './Reveal';
import { SectionHeading } from './SectionHeading';

export function RolesSection() {
  const [role, setRole] = useState<RoleId>('manager');
  const details = ROLE_DETAILS[role];

  return (
    <section id="roles" aria-labelledby="roles-title" className="border-t border-border">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 md:py-28">
        <SectionHeading
          number="03"
          label="Roles"
          title={<span id="roles-title">Three roles. Rules that do not bend.</span>}
        >
          Roles belong to a person in a workspace, so the same person can be an admin in one and an
          employee in another.
        </SectionHeading>

        <Reveal>
          <fieldset className="mb-10">
            <legend className="sr-only">Choose a role to see what it can do</legend>
            <div className="inline-flex rounded-control border border-border-strong p-1">
              {ROLE_ORDER.map((id) => (
                <label
                  key={id}
                  className={cn(
                    'cursor-pointer rounded-[5px] px-4 py-2 text-[13px] font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent sm:px-6',
                    role === id ? 'bg-ink text-canvas' : 'text-ink-muted hover:text-ink',
                  )}
                >
                  <input
                    type="radio"
                    name="role"
                    value={id}
                    checked={role === id}
                    onChange={() => setRole(id)}
                    className="sr-only"
                  />
                  {ROLE_DETAILS[id].name}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-10 md:grid-cols-[0.9fr_1.1fr] md:gap-16" aria-live="polite">
            <div key={`${role}-intro`}>
              <p className="text-3xl font-semibold tracking-tight md:text-4xl">{details.name}</p>
              <p className="mt-2 text-lg text-ink-muted">{details.line}</p>
              <h3 className="mt-8 mb-3 font-mono text-[11px] tracking-wide text-ink-muted uppercase">
                Limits
              </h3>
              <ul className="space-y-2">
                {details.limits.map((limit) => (
                  <li key={limit} className="flex gap-2.5 text-[15px]">
                    <Minus className="mt-1 size-3.5 shrink-0 text-ink-faint" aria-hidden />
                    {limit}
                  </li>
                ))}
              </ul>
            </div>
            <div key={`${role}-can`}>
              <h3 className="mb-3 font-mono text-[11px] tracking-wide text-ink-muted uppercase">
                Can
              </h3>
              <ul className="kr-stagger divide-y divide-border border-y border-border">
                {details.can.map((line, index) => (
                  <li
                    key={line}
                    style={{ '--i': index } as React.CSSProperties}
                    className="flex gap-3 py-3.5"
                  >
                    <Check className="mt-1 size-4 shrink-0 text-accent" aria-hidden />
                    <span className="leading-snug">{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Reveal>

        <Reveal className="mt-20">
          <h3 className="mb-4 text-xl font-semibold tracking-tight">The full permission table</h3>
          <div
            role="region"
            aria-label="Permission table, scrollable"
            tabIndex={0}
            className="overflow-x-auto rounded-panel border border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <table className="w-full min-w-[34rem] text-left text-[14px]">
              <caption className="sr-only">Which role holds which permission</caption>
              <thead>
                <tr className="border-b border-border text-[13px]">
                  <th scope="col" className="px-4 py-3 font-medium text-ink-muted">
                    Permission
                  </th>
                  {ROLE_ORDER.map((id) => (
                    <th
                      key={id}
                      scope="col"
                      className={cn(
                        'w-24 px-3 py-3 text-center font-medium transition-colors',
                        role === id ? 'bg-accent-soft text-accent' : 'text-ink-muted',
                      )}
                    >
                      {ROLE_DETAILS[id].name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERMISSION_ROWS.map((row) => (
                  <tr key={row.id} className="border-b border-border last:border-0">
                    <th scope="row" className="px-4 py-2.5 font-normal">
                      {row.label}
                      <span className="ml-2 hidden font-mono text-[11px] text-ink-faint md:inline">
                        {row.id}
                      </span>
                    </th>
                    {ROLE_ORDER.map((id) => {
                      const allowed = row.roles.includes(id);
                      return (
                        <td
                          key={id}
                          className={cn(
                            'px-3 py-2.5 text-center transition-colors',
                            role === id && 'bg-accent-soft/60',
                          )}
                        >
                          {allowed ? (
                            <Check className="mx-auto size-4 text-accent" aria-label="Yes" />
                          ) : (
                            <Minus className="mx-auto size-4 text-ink-faint" aria-label="No" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>

        <div className="mt-16 grid gap-x-12 gap-y-8 sm:grid-cols-2">
          {RULES.map((rule, index) => (
            <Reveal key={rule.title} delay={index * 70}>
              <div className="border-t border-border-strong pt-4">
                <h3 className="mb-1.5 font-semibold tracking-tight">{rule.title}</h3>
                <p className="leading-relaxed text-ink-muted">{rule.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
