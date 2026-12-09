/**
 * Dialog for requesting access to a resource, or renewing an active grant.
 * Limits (levels, maximum duration) come from the resource policy and are checked before submit;
 * the server checks them again.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { DurationInput } from '@/components/ui/DurationInput';
import { Field, SelectInput, TextArea, TextInput } from '@/components/ui/Field';
import { applyServerErrors } from '@/lib/formErrors';
import { formatDuration } from '@/lib/format';
import { useSession } from '@/features/auth/useSession';
import { useRequestMutations } from './requestsApi';

export type RequestTarget =
  | {
      kind: 'new';
      resourceId: string;
      resourceName: string;
      permissionLevels: string[];
      maxDurationHours: number;
      requiresApproval: boolean;
      /** Set for GitHub resources: the person must say which GitHub account to invite. */
      githubRepo?: string | undefined;
    }
  | {
      kind: 'renewal';
      grantId: string;
      resourceName: string;
      permissionLevel: string;
      maxDurationHours: number;
    };

function buildSchema(maxDurationHours: number) {
  return z.object({
    permissionLevel: z.string().min(1, 'Choose a permission level'),
    durationHours: z
      .number()
      .int('Enter a whole number')
      .min(1, 'Enter a duration')
      .max(maxDurationHours, `The maximum is ${formatDuration(maxDurationHours)}`),
    reason: z
      .string()
      .trim()
      .min(10, 'Explain why you need access (at least 10 characters)')
      .max(500),
    githubUsername: z.string().trim().max(39),
  });
}
type Form = z.infer<ReturnType<typeof buildSchema>>;

interface Props {
  orgId: string;
  target: RequestTarget | null;
  onClose: () => void;
}

function RequestForm({
  orgId,
  target,
  onClose,
}: {
  orgId: string;
  target: RequestTarget;
  onClose: () => void;
}) {
  const { create, renew } = useRequestMutations(orgId);
  const [formError, setFormError] = useState<string | null>(null);
  const isRenewal = target.kind === 'renewal';
  const { data: session } = useSession();
  const savedGithubUsername = session?.user?.githubUsername;
  const {
    register,
    control,
    getValues,
    setValue,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<Form>({
    resolver: zodResolver(buildSchema(target.maxDurationHours)),
    defaultValues: {
      permissionLevel:
        target.kind === 'new' ? (target.permissionLevels[0] ?? '') : target.permissionLevel,
      durationHours: Math.min(24, target.maxDurationHours),
      reason: '',
      githubUsername: savedGithubUsername ?? '',
    },
  });

  const durationHours = useWatch({ control, name: 'durationHours' });

  // Defaults are read once, so a saved username that arrives later is filled in unless the person already typed one.
  useEffect(() => {
    if (savedGithubUsername && !getValues('githubUsername'))
      setValue('githubUsername', savedGithubUsername);
  }, [savedGithubUsername, getValues, setValue]);
  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    if (target.kind === 'new' && target.githubRepo && !values.githubUsername) {
      setError('githubUsername', { message: 'Enter your GitHub username' });
      return;
    }
    try {
      const result =
        target.kind === 'new'
          ? await create.mutateAsync({
              resourceId: target.resourceId,
              permissionLevel: values.permissionLevel,
              durationHours: values.durationHours,
              reason: values.reason,
              ...(target.githubRepo ? { githubUsername: values.githubUsername } : {}),
            })
          : await renew.mutateAsync({
              grantId: target.grantId,
              durationHours: values.durationHours,
              reason: values.reason,
            });
      toast.success(result.status === 'approved' ? 'Access granted' : 'Request sent for review');
      onClose();
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
    }
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {formError && (
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger">
          {formError}
        </p>
      )}
      {target.kind === 'new' ? (
        <Field label="Permission level" error={errors.permissionLevel?.message}>
          <SelectInput {...register('permissionLevel')}>
            {target.permissionLevels.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </SelectInput>
        </Field>
      ) : (
        <p className="text-ink-muted">
          Current permission level:{' '}
          <span className="font-medium text-ink">{target.permissionLevel}</span>
        </p>
      )}
      <Field
        label={isRenewal ? 'Extend by' : 'Duration'}
        error={errors.durationHours?.message}
        hint={`Maximum ${formatDuration(target.maxDurationHours)}.`}
      >
        <DurationInput
          value={durationHours}
          onChange={(hours) => setValue('durationHours', hours, { shouldValidate: isSubmitted })}
        />
      </Field>
      {target.kind === 'new' && target.githubRepo && (
        <Field
          label="GitHub username"
          error={errors.githubUsername?.message}
          hint={`GitHub will invite this account to ${target.githubRepo}. You must accept the invitation for access to start.`}
        >
          <TextInput autoComplete="off" spellCheck={false} {...register('githubUsername')} />
        </Field>
      )}
      <Field label="Reason" error={errors.reason?.message} hint="Reviewers see this when deciding.">
        <TextArea {...register('reason')} />
      </Field>
      {target.kind === 'new' && !target.requiresApproval && (
        <p className="text-ink-muted">
          This resource does not need approval. Access starts as soon as you submit.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary" loading={isSubmitting}>
          {target.kind === 'new' && !target.requiresApproval ? 'Get access' : 'Send request'}
        </Button>
      </div>
    </form>
  );
}

export function RequestAccessDialog({ orgId, target, onClose }: Props) {
  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => !open && onClose()}
      title={
        target
          ? `${target.kind === 'renewal' ? 'Renew' : 'Request'} access to ${target.resourceName}`
          : 'Request access'
      }
      description="Choose how long you need it. Access ends automatically when the time is up."
    >
      {target && (
        <RequestForm
          key={target.kind === 'new' ? target.resourceId : target.grantId}
          orgId={orgId}
          target={target}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}
