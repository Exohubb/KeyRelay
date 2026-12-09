/**
 * Admin credential manager for one resource: version history (masked), saving a new version, and
 * for gateway resources a live connection check with the provider.
 */
import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, TextInput } from '@/components/ui/Field';
import { Skeleton } from '@/components/ui/StateViews';
import type { Resource } from '@/features/resources/resourcesApi';
import { errorMessage } from '@/lib/formErrors';
import { formatDateTime } from '@/lib/format';
import { useCredentialMutations, useCredentialVersions, type VerifyResult } from './vaultApi';

const RESULT_STYLE = {
  valid: { icon: CircleCheck, className: 'text-success' },
  rejected: { icon: CircleAlert, className: 'text-danger' },
  unavailable: { icon: TriangleAlert, className: 'text-warning' },
} as const;

function Body({ orgId, resource }: { orgId: string; resource: Resource }) {
  const versions = useCredentialVersions(orgId, resource.id, true);
  const { save, verify } = useCredentialMutations(orgId, resource.id);
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VerifyResult | null>(null);
  // Gateway and GitHub credentials are used by KeyRelay itself and never shown. Only vault ones are shared.
  const isManaged = resource.mechanism !== 'vault';
  const hasCredential = (versions.data?.length ?? 0) > 0;

  const submit = () => {
    setError(null);
    if (secret.trim().length < 8) return setError('Paste the full secret (at least 8 characters).');
    save.mutate(secret, {
      onSuccess: (saved) => {
        setSecret('');
        setResult(null);
        toast.success(`Credential saved as version ${saved.version}`);
      },
      onError: (e) => setError(errorMessage(e)),
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-muted">
        {resource.mechanism === 'gateway'
          ? 'Used only by the API gateway to call the provider. It is never shown to anyone, not even admins.'
          : resource.mechanism === 'direct'
            ? 'Used only to invite and remove people on GitHub. Use a fine-grained token limited to this repository. It is never shown to anyone, not even admins.'
            : 'Shown to people who have active access, and every view is recorded in the audit log.'}{' '}
        Stored encrypted. Only the last four characters are ever displayed.
      </p>

      {resource.credentialRejectedAt && (
        <p role="alert" className="flex gap-2 rounded-control bg-danger-soft px-3 py-2 text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          The provider rejected this credential. Save a new version to fix it.
        </p>
      )}

      <section aria-label="Versions">
        {versions.isPending ? (
          <Skeleton className="h-16" />
        ) : versions.error ? (
          <p role="alert" className="text-danger">
            {errorMessage(versions.error)}
          </p>
        ) : !hasCredential ? (
          <p className="rounded-control border border-dashed border-border-strong px-3 py-3 text-ink-muted">
            No credential yet. Nobody can request this resource until you add one.
          </p>
        ) : (
          <ul className="rounded-control border border-border">
            {versions.data.map((version) => (
              <li
                key={version.version}
                className="flex items-center gap-3 border-b border-border px-3 py-2 last:border-0"
              >
                <span className="font-medium">v{version.version}</span>
                <code className="font-mono text-[13px] text-ink-muted">{version.preview}</code>
                <span className="ml-auto text-right text-[13px] text-ink-muted">
                  {version.createdBy} · {formatDateTime(version.createdAt)}
                </span>
                {version.current && (
                  <span className="rounded-control bg-accent-soft px-1.5 py-0.5 text-xs font-medium text-accent">
                    Current
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex flex-col gap-3"
        noValidate
      >
        <Field
          label={hasCredential ? 'New version' : 'Credential'}
          error={error ?? undefined}
          hint={
            hasCredential ? 'Saving creates a new version. Older versions are kept.' : undefined
          }
        >
          <TextInput
            type="password"
            autoComplete="new-password"
            spellCheck={false}
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
          />
        </Field>
        <div className="flex flex-wrap justify-between gap-2">
          {isManaged && hasCredential ? (
            <Button
              loading={verify.isPending}
              onClick={() =>
                verify.mutate(undefined, {
                  onSuccess: setResult,
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              Test connection
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" variant="primary" loading={save.isPending}>
            {hasCredential ? 'Save new version' : 'Save credential'}
          </Button>
        </div>
      </form>

      {result && (
        <p role="status" className={`flex gap-2 ${RESULT_STYLE[result.status].className}`}>
          {(() => {
            const Icon = RESULT_STYLE[result.status].icon;
            return <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />;
          })()}
          {result.message}
        </p>
      )}
    </div>
  );
}

export function CredentialDialog({
  orgId,
  resource,
  onClose,
}: {
  orgId: string;
  resource: Resource | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={resource !== null}
      onOpenChange={(open) => !open && onClose()}
      title={resource ? `Credential for ${resource.name}` : 'Credential'}
    >
      {resource && <Body key={resource.id} orgId={orgId} resource={resource} />}
    </Dialog>
  );
}
