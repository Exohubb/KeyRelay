/**
 * Request details shared by the requester and reviewer views: reason, conversation and decision.
 */
import { formatDateTime, formatDuration } from '@/lib/format';
import type { AccessRequest } from './requestsApi';

export function RequestSummary({ request }: { request: AccessRequest }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
      <dt className="text-ink-muted">Resource</dt>
      <dd className="font-medium">{request.resource.name}</dd>
      <dt className="text-ink-muted">Requested by</dt>
      <dd>
        {request.requester.name} <span className="text-ink-muted">({request.requester.email})</span>
      </dd>
      <dt className="text-ink-muted">Type</dt>
      <dd>{request.type === 'renewal' ? 'Renewal' : 'New access'}</dd>
      <dt className="text-ink-muted">Level</dt>
      <dd>{request.permissionLevel}</dd>
      <dt className="text-ink-muted">Duration</dt>
      <dd>{formatDuration(request.durationHours)}</dd>
      <dt className="text-ink-muted">Sent</dt>
      <dd>{formatDateTime(request.createdAt)}</dd>
      <dt className="text-ink-muted">Reason</dt>
      <dd className="whitespace-pre-wrap">{request.reason}</dd>
    </dl>
  );
}

export function RequestConversation({ request }: { request: AccessRequest }) {
  if (request.thread.length === 0 && !request.decision) return null;
  return (
    <section aria-label="Conversation" className="flex flex-col gap-2 border-t border-border pt-3">
      {request.thread.map((message, index) => (
        <div key={index} className="rounded-control bg-subtle px-3 py-2">
          <div className="flex justify-between gap-2 text-xs text-ink-muted">
            <span>
              {message.author.name} · {message.kind === 'info_request' ? 'asked' : 'replied'}
            </span>
            <span>{formatDateTime(message.createdAt)}</span>
          </div>
          <p className="mt-0.5 whitespace-pre-wrap">{message.message}</p>
        </div>
      ))}
      {request.decision && (
        <div className="rounded-control border border-border px-3 py-2">
          <div className="text-xs text-ink-muted">
            {request.status === 'rejected' ? 'Rejected' : 'Approved'}
            {request.decision.automatic ? ' automatically by policy' : ''} ·{' '}
            {formatDateTime(request.decision.decidedAt)}
          </div>
          {request.status === 'approved' &&
            request.decision.permissionLevel &&
            request.decision.durationHours && (
              <p className="mt-0.5">
                Granted {request.decision.permissionLevel} for{' '}
                {formatDuration(request.decision.durationHours)}.
              </p>
            )}
          {request.decision.note && (
            <p className="mt-0.5 whitespace-pre-wrap">{request.decision.note}</p>
          )}
        </div>
      )}
    </section>
  );
}
