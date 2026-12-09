/**
 * Status indicators for access grants and requests. Each status has an icon and a label, so
 * color is never the only signal.
 */
import {
  Ban,
  CircleCheck,
  CircleX,
  Clock,
  HelpCircle,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { cn } from '@/lib/cn';

interface StatusStyle {
  label: string;
  icon: ComponentType<{ className?: string }>;
  className: string;
}

const GRANT_STATUS: Record<string, StatusStyle> = {
  active: { label: 'Active', icon: CircleCheck, className: 'bg-success-soft text-success' },
  approved: { label: 'Approved', icon: LoaderCircle, className: 'bg-accent-soft text-accent' },
  provisioning: {
    label: 'Waiting for provider',
    icon: LoaderCircle,
    className: 'bg-accent-soft text-accent',
  },
  expired: { label: 'Expired', icon: Clock, className: 'bg-subtle text-ink-muted' },
  revocation_pending: {
    label: 'Removing access',
    icon: TriangleAlert,
    className: 'bg-warning-soft text-warning',
  },
  revoked: { label: 'Revoked', icon: Ban, className: 'bg-danger-soft text-danger' },
  failed: { label: 'Failed', icon: CircleX, className: 'bg-danger-soft text-danger' },
};

const REQUEST_STATUS: Record<string, StatusStyle> = {
  pending: { label: 'Pending review', icon: Clock, className: 'bg-warning-soft text-warning' },
  needs_info: { label: 'Needs information', icon: HelpCircle, className: 'bg-info-soft text-info' },
  approved: { label: 'Approved', icon: CircleCheck, className: 'bg-success-soft text-success' },
  rejected: { label: 'Rejected', icon: CircleX, className: 'bg-danger-soft text-danger' },
  cancelled: { label: 'Cancelled', icon: Ban, className: 'bg-subtle text-ink-muted' },
};

function StatusPill({ style }: { style: StatusStyle }) {
  const Icon = style.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-control px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
        style.className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {style.label}
    </span>
  );
}

const fallback: StatusStyle = {
  label: 'Unknown',
  icon: HelpCircle,
  className: 'bg-subtle text-ink-muted',
};

export const GrantStatusBadge = ({ status }: { status: string }) => (
  <StatusPill style={GRANT_STATUS[status] ?? fallback} />
);
export const RequestStatusBadge = ({ status }: { status: string }) => (
  <StatusPill style={REQUEST_STATUS[status] ?? fallback} />
);
