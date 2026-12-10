/**
 * "Organization": how a workspace is shaped (departments, managers, people, resources with policies)
 * and the four steps an admin takes to set one up. The connectors draw themselves as it scrolls in.
 */
import { cn } from '@/lib/cn';
import { Reveal } from './Reveal';
import { SectionHeading } from './SectionHeading';
import { useInView } from './useInView';

const PEOPLE = [
  { name: 'Marcus Webb', role: 'Manager', dept: 0 },
  { name: 'Elena Soto', role: 'Employee', dept: 0 },
  { name: 'Aisha Khan', role: 'Employee', dept: 1 },
  { name: 'Tom Okafor', role: 'Employee', dept: 1 },
] as const;

const DEPARTMENTS = ['Engineering', 'Data'] as const;
const SETUP = [
  ['Add a resource', 'Pick how it is delivered and set its policy.'],
  ['Create a department', 'Departments connect people to the managers who decide for them.'],
  ['Assign a manager', 'Managers are notified of requests from their department.'],
  ['Invite your team', 'Invitations are tied to an email address and expire after seven days.'],
] as const;

const RESOURCES = [
  { name: 'Gemini API', via: 'Gateway', policy: 'Approval · up to 14 days · Engineering and Data' },
  { name: 'Platform repository', via: 'GitHub', policy: 'Approval · up to 30 days · everyone' },
  { name: 'Staging sandbox', via: 'Vault', policy: 'No approval · up to 8 hours · everyone' },
] as const;

/** Curves between two columns. Row centres are fixed fractions of the height, so they meet the boxes. */
function Connectors({ paths, offset }: { paths: string[]; offset: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="hidden h-full w-full md:block"
    >
      {paths.map((d, index) => (
        <path
          key={d}
          d={d}
          pathLength="100"
          fill="none"
          stroke="var(--kr-border-strong)"
          strokeWidth="1.4"
          vectorEffect="non-scaling-stroke"
          className="kr-draw"
          style={{ '--delay': `${(offset + index) * 120}ms` } as React.CSSProperties}
        />
      ))}
    </svg>
  );
}

const NODE = 'rounded-panel border border-border bg-surface px-3.5 py-2.5';

export function OrganizationSection() {
  const [ref, visible] = useInView<HTMLDivElement>({ once: true, threshold: 0.25 });

  return (
    <section id="organization" aria-labelledby="org-title" className="border-t border-border">
      <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 md:py-28">
        <SectionHeading
          number="05"
          label="Organization"
          title={<span id="org-title">A workspace is an org chart with policies attached.</span>}
        >
          Departments say who decides for whom. Resources carry their own rules. Everything is
          scoped to the workspace, so two companies never see each other.
        </SectionHeading>

        <Reveal>
          <p className="mb-3 font-mono text-[11px] tracking-wide text-ink-faint uppercase">
            Example workspace
          </p>
          <div ref={ref} data-visible={visible}>
            <div className="grid gap-4 md:h-[26rem] md:grid-cols-[1fr_4.5rem_1fr_4.5rem_1fr] md:gap-0">
              <div className="flex items-center">
                <div className={cn(NODE, 'w-full border-ink')}>
                  <p className="font-mono text-[11px] text-ink-muted uppercase">Workspace</p>
                  <p className="mt-1 font-semibold">Northwind Labs</p>
                  <p className="mt-1 text-[12.5px] text-ink-muted">Admin: Priya Raman</p>
                </div>
              </div>
              <Connectors
                paths={['M 0 50 C 50 50 50 25 100 25', 'M 0 50 C 50 50 50 75 100 75']}
                offset={0}
              />
              <div className="grid gap-4 md:grid-rows-2 md:gap-0">
                {DEPARTMENTS.map((dept, index) => (
                  <div key={dept} className="flex items-center">
                    <div className={cn(NODE, 'w-full')}>
                      <p className="font-mono text-[11px] text-ink-muted uppercase">Department</p>
                      <p className="mt-1 font-semibold">{dept}</p>
                      <p className="mt-1 text-[12.5px] text-ink-muted">
                        {index === 0 ? 'Manager: Marcus Webb' : 'No manager yet: admins decide'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <Connectors
                paths={[
                  'M 0 25 C 50 25 50 12.5 100 12.5',
                  'M 0 25 C 50 25 50 37.5 100 37.5',
                  'M 0 75 C 50 75 50 62.5 100 62.5',
                  'M 0 75 C 50 75 50 87.5 100 87.5',
                ]}
                offset={2}
              />
              <div className="grid gap-3 md:grid-rows-4 md:gap-0">
                {PEOPLE.map((person) => (
                  <div key={person.name} className="flex items-center">
                    <div
                      className={cn(NODE, 'flex w-full items-baseline justify-between gap-3 py-2')}
                    >
                      <span className="text-[14px] font-medium">{person.name}</span>
                      <span className="font-mono text-[11px] text-ink-muted">
                        <span className="md:hidden">{DEPARTMENTS[person.dept]} · </span>
                        {person.role}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Reveal>

        <div className="mt-20 grid gap-14 lg:grid-cols-2 lg:gap-20">
          <Reveal>
            <h3 className="mb-5 text-xl font-semibold tracking-tight">
              Resources carry their own rules
            </h3>
            <ul className="divide-y divide-border border-y border-border">
              {RESOURCES.map((resource) => (
                <li key={resource.name} className="py-3.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">{resource.name}</span>
                    <span className="font-mono text-[11px] text-accent uppercase">
                      {resource.via}
                    </span>
                  </div>
                  <p className="mt-1 text-[13.5px] text-ink-muted">{resource.policy}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 font-mono text-[11px] text-ink-faint">
              Examples of policies, not a fixed list.
            </p>
          </Reveal>

          <Reveal delay={100}>
            <h3 className="mb-5 text-xl font-semibold tracking-tight">
              Setting one up takes four steps
            </h3>
            <ol className="divide-y divide-border border-y border-border">
              {SETUP.map(([title, text], index) => (
                <li key={title} className="flex gap-4 py-3.5">
                  <span className="font-mono text-[13px] text-accent">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <p className="font-medium">{title}</p>
                    <p className="mt-0.5 text-[13.5px] text-ink-muted">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-5 text-[14px] leading-relaxed text-ink-muted">
              Day to day, an admin works from Approvals, Active access, Usage, People and the Audit
              log, and gets alerts when something needs a human.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
