/**
 * Reviewer's decision dialog. Shows the full request, then lets the reviewer approve (optionally
 * changing level or duration within policy), ask for more information, or reject with a reason.
 */
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { DurationInput } from '@/components/ui/DurationInput';
import { Field, SelectInput, TextArea, TextInput } from '@/components/ui/Field';
import { RequestStatusBadge } from '@/components/ui/StatusBadges';
import { errorMessage } from '@/lib/formErrors';
import { formatDuration } from '@/lib/format';
import type { AccessRequest } from './requestsApi';
import { useRequestMutations } from './requestsApi';
import { RequestConversation, RequestSummary } from './RequestThread';

type Mode = 'approve' | 'request_info' | 'reject';
const MODES: { value: Mode; label: string }[] = [
  { value: 'approve', label: 'Approve' },
  { value: 'request_info', label: 'Ask a question' },
  { value: 'reject', label: 'Reject' },
];

function DecisionForm({
  orgId,
  request,
  onClose,
}: {
  orgId: string;
  request: AccessRequest;
  onClose: () => void;
}) {
  const { approve, reject, requestInfo } = useRequestMutations(orgId);
  const [mode, setMode] = useState<Mode>('approve');
  const [level, setLevel] = useState(request.permissionLevel);
  const [hours, setHours] = useState(request.durationHours);
  const maxDaily = request.resource.gatewayDailyRequestLimit;
  const [dailyLimit, setDailyLimit] = useState<number | ''>(maxDaily ?? '');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const busy = approve.isPending || reject.isPending || requestInfo.isPending;

  const finish = (message: string) => ({
    onSuccess: () => {
      toast.success(message);
      onClose();
    },
    onError: (e: unknown) => setError(errorMessage(e)),
  });

  const submit = () => {
    setError(null);
    if (mode === 'approve') {
      if (hours < 1 || hours > request.resource.maxDurationHours) {
        return setError(
          `Duration must be between 1 hour and ${formatDuration(request.resource.maxDurationHours)}.`,
        );
      }
      if (maxDaily !== null && dailyLimit !== '' && (dailyLimit < 1 || dailyLimit > maxDaily)) {
        return setError(`The daily request limit must be between 1 and ${maxDaily}.`);
      }
      approve.mutate(
        {
          id: request.id,
          permissionLevel: level,
          durationHours: hours,
          // Only send a cap when the reviewer lowered it; otherwise the resource default applies.
          ...(maxDaily !== null && dailyLimit !== '' && dailyLimit < maxDaily
            ? { dailyRequestLimit: dailyLimit }
            : {}),
          note: text.trim() || undefined,
        },
        finish('Request approved'),
      );
    } else if (text.trim().length < 3) {
      setError(mode === 'reject' ? 'Explain why this is rejected.' : 'Write your question.');
    } else if (mode === 'reject') {
      reject.mutate({ id: request.id, note: text.trim() }, finish('Request rejected'));
    } else {
      requestInfo.mutate({ id: request.id, message: text.trim() }, finish('Question sent'));
    }
  };

  const changed = level !== request.permissionLevel || hours !== request.durationHours;

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      <fieldset>
        <legend className="sr-only">Decision</legend>
        <div className="grid grid-cols-3 gap-1 rounded-control bg-subtle p-1">
          {MODES.map((option) => (
            <label
              key={option.value}
              className="cursor-pointer rounded-control px-2 py-1.5 text-center text-[13px] font-medium text-ink-muted has-[:checked]:bg-surface has-[:checked]:text-ink has-[:checked]:shadow-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
            >
              <input
                type="radio"
                name="decision"
                className="sr-only"
                checked={mode === option.value}
                onChange={() => {
                  setMode(option.value);
                  setError(null);
                }}
              />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>

      {mode === 'approve' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Permission level">
            <SelectInput value={level} onChange={(event) => setLevel(event.target.value)}>
              {request.resource.permissionLevels.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field
            label="Duration"
            hint={`Maximum ${formatDuration(request.resource.maxDurationHours)}.`}
          >
            <DurationInput value={hours} onChange={setHours} />
          </Field>
        </div>
      )}
      {mode === 'approve' && maxDaily !== null && (
        <Field
          label="Daily request limit"
          hint={`Gateway requests per day for this person. The resource allows up to ${maxDaily}.`}
        >
          <TextInput
            type="number"
            min={1}
            max={maxDaily}
            value={dailyLimit}
            onChange={(event) =>
              setDailyLimit(event.target.value === '' ? '' : Number(event.target.value))
            }
          />
        </Field>
      )}
      <Field
        label={
          mode === 'approve'
            ? 'Note (optional)'
            : mode === 'reject'
              ? 'Reason for rejecting'
              : 'Your question'
        }
        error={error ?? undefined}
      >
        <TextArea value={text} onChange={(event) => setText(event.target.value)} />
      </Field>
      {mode === 'approve' && changed && (
        <p className="text-[13px] text-ink-muted">
          You are approving different terms than requested.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant={mode === 'reject' ? 'danger' : 'primary'} loading={busy} onClick={submit}>
          {mode === 'approve'
            ? 'Approve request'
            : mode === 'reject'
              ? 'Reject request'
              : 'Send question'}
        </Button>
      </div>
    </div>
  );
}

export function ReviewDialog({
  orgId,
  request,
  onClose,
}: {
  orgId: string;
  request: AccessRequest | null;
  onClose: () => void;
}) {
  const isOpen = request?.status === 'pending' || request?.status === 'needs_info';
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Review access request"
      description="Approve, ask for more detail, or reject. The requester is told your decision."
    >
      {request && (
        <div className="flex flex-col gap-4">
          <RequestStatusBadge status={request.status} />
          <RequestSummary request={request} />
          <RequestConversation request={request} />
          {isOpen ? (
            <DecisionForm
              key={request.id + request.status}
              orgId={orgId}
              request={request}
              onClose={onClose}
            />
          ) : (
            <div className="flex justify-end">
              <Button variant="primary" onClick={onClose}>
                Close
              </Button>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
