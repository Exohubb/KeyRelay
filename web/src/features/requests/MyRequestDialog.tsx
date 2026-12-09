/**
 * The requester's view of one request: status, the conversation, and the actions that apply
 * (answer a reviewer's question, or cancel while it is still open).
 */
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, TextArea } from '@/components/ui/Field';
import { RequestStatusBadge } from '@/components/ui/StatusBadges';
import { errorMessage } from '@/lib/formErrors';
import type { AccessRequest } from './requestsApi';
import { useRequestMutations } from './requestsApi';
import { RequestConversation, RequestSummary } from './RequestThread';

function Body({
  orgId,
  request,
  onClose,
}: {
  orgId: string;
  request: AccessRequest;
  onClose: () => void;
}) {
  const { reply, cancel } = useRequestMutations(orgId);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const isOpen = request.status === 'pending' || request.status === 'needs_info';

  const sendReply = () => {
    if (message.trim().length < 3) return setError('Write at least a few words.');
    setError(null);
    reply.mutate(
      { id: request.id, message: message.trim() },
      {
        onSuccess: () => {
          toast.success('Reply sent');
          onClose();
        },
        onError: (e) => setError(errorMessage(e)),
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <RequestStatusBadge status={request.status} />
      <RequestSummary request={request} />
      <RequestConversation request={request} />
      {request.status === 'needs_info' && (
        <Field label="Your reply" error={error ?? undefined}>
          <TextArea value={message} onChange={(event) => setMessage(event.target.value)} />
        </Field>
      )}
      <div className="flex justify-end gap-2">
        {isOpen && (
          <Button
            loading={cancel.isPending}
            onClick={() =>
              cancel.mutate(request.id, {
                onSuccess: () => {
                  toast.success('Request cancelled');
                  onClose();
                },
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            Cancel request
          </Button>
        )}
        {request.status === 'needs_info' ? (
          <Button variant="primary" loading={reply.isPending} onClick={sendReply}>
            Send reply
          </Button>
        ) : (
          <Button variant={isOpen ? 'secondary' : 'primary'} onClick={onClose}>
            Close
          </Button>
        )}
      </div>
    </div>
  );
}

export function MyRequestDialog({
  orgId,
  request,
  onClose,
}: {
  orgId: string;
  request: AccessRequest | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => !open && onClose()}
      title="Access request"
      description="Track the decision and answer questions from reviewers."
    >
      {request && (
        <Body key={request.id + request.status} orgId={orgId} request={request} onClose={onClose} />
      )}
    </Dialog>
  );
}
