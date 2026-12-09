/**
 * Controlled credential retrieval for people with access to a vault resource. The secret is kept
 * only in this component's state (never in the shared query cache), hides itself after 30
 * seconds, and is cleared when the dialog closes.
 */
import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { Dialog } from '@/components/ui/Dialog';
import { errorMessage } from '@/lib/formErrors';
import { revealCredential } from './vaultApi';

const VISIBLE_SECONDS = 30;

function Body({
  orgId,
  resourceId,
  onClose,
}: {
  orgId: string;
  resourceId: string;
  onClose: () => void;
}) {
  const [secret, setSecret] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(VISIBLE_SECONDS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (secret === null) return;
    const timer = setInterval(() => {
      setSecondsLeft((current) => {
        if (current <= 1) {
          setSecret(null);
          return VISIBLE_SECONDS;
        }
        return current - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [secret]);

  const reveal = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await revealCredential(orgId, resourceId);
      setSecondsLeft(VISIBLE_SECONDS);
      setSecret(result.secret);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger">
          {error}
        </p>
      )}
      {secret === null ? (
        <>
          <p className="text-ink-muted">
            Viewing this credential is recorded in the audit log with your name and the time.
          </p>
          <div className="flex justify-end gap-2">
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={loading} onClick={() => void reveal()}>
              <Eye className="size-4" aria-hidden /> Show credential
            </Button>
          </div>
        </>
      ) : (
        <>
          <code
            data-testid="revealed-secret"
            className="block rounded-control border border-border bg-subtle p-3 font-mono text-[13px] break-all select-all"
          >
            {secret}
          </code>
          <p className="text-[13px] text-ink-muted">
            Hides in {secondsLeft}s. If you copy this, revoking your access later does not
            invalidate the copy. An admin has to rotate it at the provider.
          </p>
          <div className="flex justify-end gap-2">
            <CopyButton value={secret} />
            <Button onClick={() => setSecret(null)}>
              <EyeOff className="size-4" aria-hidden /> Hide
            </Button>
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function RevealCredentialDialog({
  orgId,
  resource,
  onClose,
}: {
  orgId: string;
  resource: { id: string; name: string } | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={resource !== null}
      onOpenChange={(open) => !open && onClose()}
      title={resource ? `Credential for ${resource.name}` : 'Credential'}
    >
      {resource && (
        <Body key={resource.id} orgId={orgId} resourceId={resource.id} onClose={onClose} />
      )}
    </Dialog>
  );
}
