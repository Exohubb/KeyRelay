/**
 * Confirms and runs employee offboarding, then reports exactly what happened, including provider-side
 * removals that still wait for confirmation, instead of claiming everything is finished.
 */
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { errorMessage } from '@/lib/formErrors';
import { useOffboardMember, type Member, type OffboardingResult } from './membersApi';

function Body({ orgId, member, onClose }: { orgId: string; member: Member; onClose: () => void }) {
  const offboard = useOffboardMember(orgId);
  const [result, setResult] = useState<OffboardingResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (result) {
    return (
      <div className="flex flex-col gap-4">
        <p className="flex items-center gap-2 font-medium text-success">
          <CircleCheck className="size-4" aria-hidden /> {member.name} can no longer sign in to this
          workspace.
        </p>
        <ul className="list-disc pl-5 text-ink-muted">
          <li>
            {result.revokedNow} {result.revokedNow === 1 ? 'access was' : 'accesses were'} revoked
            immediately.
          </li>
          <li>
            {result.cancelledRequests} open{' '}
            {result.cancelledRequests === 1 ? 'request was' : 'requests were'} cancelled.
          </li>
          {result.stoppedManaging > 0 && (
            <li>
              Removed as manager of {result.stoppedManaging}{' '}
              {result.stoppedManaging === 1 ? 'department' : 'departments'}.
            </li>
          )}
        </ul>
        {result.awaitingProviderConfirmation > 0 && (
          <p className="flex gap-2 rounded-control bg-warning-soft px-3 py-2 text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {result.awaitingProviderConfirmation} GitHub{' '}
            {result.awaitingProviderConfirmation === 1 ? 'removal is' : 'removals are'} in progress.
            They show as "Removing access" until GitHub confirms, and you are alerted if one cannot
            be completed.
          </p>
        )}
        <p className="text-[13px] text-ink-muted">
          Credentials they already copied stay valid until rotated at the provider.
        </p>
        <div className="flex justify-end">
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="list-disc pl-5 text-ink-muted">
        <li>They are signed out of this workspace immediately.</li>
        <li>Their vault and gateway access is revoked and API keys stop working.</li>
        <li>GitHub access is removed, and only reported as removed once GitHub confirms.</li>
        <li>Their open requests are cancelled and they stop managing departments.</li>
      </ul>
      {error && (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="danger"
          loading={offboard.isPending}
          onClick={() =>
            offboard.mutate(member.userId, {
              onSuccess: setResult,
              onError: (e) => setError(errorMessage(e)),
            })
          }
        >
          Offboard {member.name.split(' ')[0]}
        </Button>
      </div>
    </div>
  );
}

export function OffboardDialog({
  orgId,
  member,
  onClose,
}: {
  orgId: string;
  member: Member | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={member !== null}
      onOpenChange={(open) => !open && onClose()}
      title={member ? `Offboard ${member.name}?` : 'Offboard'}
      description={member?.email}
    >
      {member && <Body key={member.userId} orgId={orgId} member={member} onClose={onClose} />}
    </Dialog>
  );
}
