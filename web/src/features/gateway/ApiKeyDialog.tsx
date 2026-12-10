/**
 * Virtual API key management for one gateway grant. A new key is shown once, together with
 * copy-ready instructions. The company's real provider key is never part of this flow.
 */
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { CodeBlock } from '@/components/ui/CodeBlock';
import { CopyButton } from '@/components/ui/CopyButton';
import { Dialog } from '@/components/ui/Dialog';
import { Skeleton } from '@/components/ui/StateViews';
import type { Grant } from '@/features/grants/grantsApi';
import { errorMessage } from '@/lib/formErrors';
import { formatDateTime, formatRelative } from '@/lib/format';
import { useKeyMutations, useMyKeys, type CreatedKey } from './keysApi';

/** Lists the model names the provider accepts today, so nobody has to guess one. */
const listModelsCommand = (baseUrl: string, key: string) =>
  [`curl ${baseUrl}/models \\`, `  -H "Authorization: Bearer ${key}"`].join('\n');
const chatCommand = (baseUrl: string, key: string) =>
  [
    `curl ${baseUrl}/chat/completions \\`,
    `  -H "Authorization: Bearer ${key}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{`,
    `    "model": "MODEL_NAME",`,
    `    "messages": [{"role": "user", "content": "Hello"}]`,
    `  }'`,
  ].join('\n');
/** A labelled value with a copy button beside it. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium">{label}</p>
      <div className="flex items-start gap-2">{children}</div>
    </div>
  );
}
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
      <div className="flex flex-col gap-5">
        <p className="rounded-control bg-warning-soft px-3 py-2 text-warning">
          Copy this key now. For your security it is shown only once, and KeyRelay cannot show it
          again.
        </p>
        <div className="flex flex-col gap-3">
          <Field label="Your API key">
            <code
              data-testid="new-api-key"
              className="min-w-0 flex-1 rounded-control border border-border bg-subtle px-3 py-2 font-mono text-[13px] break-all select-all"
            >
              {created.key}
            </code>
            <CopyButton value={created.key} ariaLabel="Copy API key" />
          </Field>
          <Field label="Gateway address">
            <code className="min-w-0 flex-1 rounded-control border border-border bg-subtle px-3 py-2 font-mono text-[13px] break-all select-all">
              {created.gatewayBaseUrl}
            </code>
            <CopyButton value={created.gatewayBaseUrl} ariaLabel="Copy gateway address" />
          </Field>
        </div>
        <div className="flex flex-col gap-3">
          <div>
            <h3 className="text-[13px] font-medium">Try it from a terminal</h3>
            <p className="text-[13px] text-ink-muted">
              Works with any OpenAI-compatible client. Use the address and key above as its base URL
              and API key.
            </p>
          </div>
          <CodeBlock
            title="1. See which models you can use"
            value={listModelsCommand(created.gatewayBaseUrl, created.key)}
            copyLabel="Copy the list-models command"
            testId="example-list-models"
          />
          <CodeBlock
            title="2. Send a message"
            hint="Replace MODEL_NAME with an id from step 1."
            value={chatCommand(created.gatewayBaseUrl, created.key)}
            copyLabel="Copy the chat command"
            testId="example-chat"
          />
        </div>
        <div className="flex justify-end">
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
      size="wide"
    >
      {grant && <Body key={grant.id} orgId={orgId} grant={grant} onClose={onClose} />}
    </Dialog>
  );
}
