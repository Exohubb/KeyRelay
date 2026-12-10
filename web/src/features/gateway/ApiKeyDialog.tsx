/**
 * Virtual API key management for one gateway grant. A new key is shown once, together with
 * copy-ready instructions. The company's real provider key is never part of this flow.
 */
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { CopyButton } from '@/components/ui/CopyButton';
import { Dialog } from '@/components/ui/Dialog';
import { Skeleton } from '@/components/ui/StateViews';
import type { Grant } from '@/features/grants/grantsApi';
import { errorMessage } from '@/lib/formErrors';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useKeyMutations, useMyKeys, type CreatedKey } from './keysApi';

/** Step 1 lists the model names the provider accepts today, so nobody has to guess one. */
const exampleFor = (baseUrl: string, key: string) =>
  [
    `# 1. See which models you can use`,
    `curl ${baseUrl}/models \\\n  -H "Authorization: Bearer ${key}"`,
    ``,
    `# 2. Ask one. Replace MODEL_NAME with an id from step 1`,
    `curl ${baseUrl}/chat/completions \\\n  -H "Authorization: Bearer ${key}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model": "MODEL_NAME", "messages": [{"role": "user", "content": "Hello"}]}'`,
  ].join('\n');
function Body({ orgId, grant, onClose }: { orgId: string; grant: Grant; onClose: () => void }) {
  const keys = useMyKeys(orgId);
  const { create, revoke } = useKeyMutations(orgId);
  const [created, setCreated] = useState<CreatedKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = keys.data?.find((key) => key.grantId === grant.id && key.status === 'active');

  const createKey = () => {
    setError(null);
    create.mutate(grant.id, { onSuccess: setCreated, onError: (e) => setError(errorMessage(e)) });
  };

  if (created) {
    return (
      <div className="flex flex-col gap-4">
        <p className="rounded-control bg-warning-soft px-3 py-2 text-warning">
          Copy this key now. For your security it is shown only once, and KeyRelay cannot show it
          again.
        </p>
        <code
          data-testid="new-api-key"
          className="block rounded-control border border-border bg-subtle p-3 font-mono text-[13px] break-all select-all"
        >
          {created.key}
        </code>
        <div>
          <p className="mb-1.5 text-[13px] font-medium">Use it with any OpenAI-compatible client</p>
          <pre className="rounded-control border border-border bg-subtle p-3 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap">
            {exampleFor(created.gatewayBaseUrl, created.key)}
          </pre>
        </div>
        <div className="flex justify-end gap-2">
          <CopyButton value={created.key} label="Copy key" />
          <Button variant="primary" onClick={onClose}>
            I have saved it
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-muted">
        Your key sends requests through KeyRelay's gateway. The company's provider key stays on the
        server. The key stops working the moment your access ends or is revoked.
      </p>
      {error && (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger">
          {error}
        </p>
      )}
      {keys.isPending ? (
        <Skeleton className="h-12" />
      ) : active ? (
        <div className="flex items-center gap-3 rounded-control border border-border px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <code className="font-mono text-[13px]">{active.hint}</code>
            <div className="text-[13px] text-ink-muted">
              Created {formatDateTime(active.createdAt)} ·{' '}
              {active.lastUsedAt ? `last used ${formatRelative(active.lastUsedAt)}` : 'never used'}
            </div>
          </div>
          <Button
            size="sm"
            loading={revoke.isPending}
            onClick={() =>
              revoke.mutate(active.id, {
                onSuccess: () => toast.success('Key revoked. It stops working immediately.'),
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            Revoke
          </Button>
        </div>
      ) : (
        <p className="rounded-control border border-dashed border-border-strong px-3 py-3 text-ink-muted">
          You do not have a key for this resource yet.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Close</Button>
        <Button variant="primary" loading={create.isPending} onClick={createKey}>
          {active ? 'Create new key' : 'Create key'}
        </Button>
      </div>
      {active && (
        <p className="text-[13px] text-ink-muted">Creating a new key revokes the current one.</p>
      )}
    </div>
  );
}

export function ApiKeyDialog({
  orgId,
  grant,
  onClose,
}: {
  orgId: string;
  grant: Grant | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={grant !== null}
      onOpenChange={(open) => !open && onClose()}
      title={grant ? `API key for ${grant.resource.name}` : 'API key'}
    >
      {grant && <Body key={grant.id} orgId={orgId} grant={grant} onClose={onClose} />}
    </Dialog>
  );
}
