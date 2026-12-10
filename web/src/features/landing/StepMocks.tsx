/**
 * Small illustrative screens for the "How it works" story. They use the same tokens and wording as the
 * real app, and every one is labelled as an example, because the people and numbers are made up.
 */
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';

function Frame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-panel border border-border bg-surface shadow-[0_1px_0_var(--kr-border)]">
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <span className="text-[13px] font-medium">{label}</span>
        <span className="font-mono text-[10px] tracking-wide text-ink-faint uppercase">
          Example
        </span>
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-border py-2 text-[13px] last:border-0">
      <dt className="text-ink-muted">{k}</dt>
      <dd className="text-right font-medium">{v}</dd>
    </div>
  );
}

function Pill({
  tone,
  children,
}: {
  tone: 'warning' | 'success' | 'neutral';
  children: React.ReactNode;
}) {
  const tones = {
    warning: 'bg-warning-soft text-warning',
    success: 'bg-success-soft text-success',
    neutral: 'bg-subtle text-ink-muted',
  };
  return (
    <span
      className={cn('inline-flex rounded-control px-1.5 py-0.5 text-xs font-medium', tones[tone])}
    >
      {children}
    </span>
  );
}

export function PolicyMock() {
  return (
    <Frame label="Gemini API · access policy">
      <dl>
        <Row k="Delivered through" v="API gateway" />
        <Row k="Permission levels" v="read" />
        <Row k="Longest a person can hold it" v="14 days" />
        <Row k="Needs approval" v="Yes" />
        <Row k="Who can ask" v="Engineering, Data" />
        <Row k="Limits per person" v="20 / minute · 500 / day" />
        <Row k="Allowed models" v="gemini-flash-latest" />
      </dl>
    </Frame>
  );
}

export function RequestMock() {
  return (
    <Frame label="Request access to Gemini API">
      <div className="space-y-3 text-[13px]">
        <div>
          <p className="mb-1 font-medium">Permission level</p>
          <p className="rounded-control border border-border-strong px-3 py-2">read</p>
        </div>
        <div>
          <p className="mb-1 font-medium">Duration</p>
          <p className="rounded-control border border-border-strong px-3 py-2">3 days</p>
          <p className="mt-1 text-ink-muted">Maximum 14 days.</p>
        </div>
        <div>
          <p className="mb-1 font-medium">Reason</p>
          <p className="rounded-control border border-border-strong px-3 py-2 leading-snug">
            Prototyping the support-assistant evaluation for the Q3 launch
          </p>
        </div>
        <div className="flex items-center justify-between pt-1">
          <Pill tone="warning">Pending review</Pill>
          <span className="rounded-control bg-accent px-3 py-1.5 font-medium text-accent-ink">
            Send request
          </span>
        </div>
      </div>
    </Frame>
  );
}

export function ReviewMock() {
  return (
    <Frame label="Review access request">
      <div className="space-y-3 text-[13px]">
        <p>
          <span className="font-medium">Elena Soto</span>{' '}
          <span className="text-ink-muted">asks for</span> read on Gemini API for 3 days
        </p>
        <div className="grid grid-cols-3 gap-1 rounded-control bg-subtle p-1 text-center font-medium">
          <span className="rounded-control bg-surface py-1.5 shadow-sm">Approve</span>
          <span className="py-1.5 text-ink-muted">Ask a question</span>
          <span className="py-1.5 text-ink-muted">Reject</span>
        </div>
        <dl className="rounded-control border border-border px-3">
          <Row
            k="Duration"
            v={
              <span>
                3 days → <span className="text-accent">2 days</span>
              </span>
            }
          />
          <Row
            k="Daily request limit"
            v={
              <span>
                500 → <span className="text-accent">200</span>
              </span>
            }
          />
        </dl>
        <p className="text-ink-muted">
          You are approving different terms than requested. Your own requests are always reviewed by
          someone else.
        </p>
      </div>
    </Frame>
  );
}

export function DeliveredMock() {
  return (
    <Frame label="My access · Gemini API">
      <div className="space-y-3 text-[13px]">
        <div className="flex items-center justify-between">
          <span className="font-medium">read · ends in 2 days</span>
          <Pill tone="success">Active</Pill>
        </div>
        <pre className="overflow-x-auto rounded-control border border-border bg-subtle p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-all">
          {`curl …/gateway/v1/chat/completions \\
  -H "Authorization: Bearer kr_live_Ab3x…9fQz"`}
        </pre>
        <ul className="space-y-1.5">
          {[
            'Key and access checked on every request',
            'Limits and model rules enforced',
            'Each call recorded without storing prompts',
          ].map((line) => (
            <li key={line} className="flex items-center gap-2">
              <Check className="size-3.5 shrink-0 text-success" aria-hidden />
              {line}
            </li>
          ))}
        </ul>
        <p className="rounded-control bg-danger-soft px-3 py-2 font-mono text-[12px] text-danger">
          After revoking: 403 Your access to this resource was revoked.
        </p>
      </div>
    </Frame>
  );
}

export const STEP_MOCKS = [PolicyMock, RequestMock, ReviewMock, DeliveredMock] as const;
