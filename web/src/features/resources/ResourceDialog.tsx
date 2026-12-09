/**
 * Admin form to create or edit a resource and its access policy.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { DurationInput } from '@/components/ui/DurationInput';
import { Field, SelectInput, TextArea, TextInput } from '@/components/ui/Field';
import { useDepartments } from '@/features/departments/departmentsApi';
import { applyServerErrors } from '@/lib/formErrors';
import {
  CATEGORY_LABELS,
  GATEWAY_PROVIDER_OPTIONS,
  MECHANISM_LABELS,
  useResourceMutations,
  type AccessMechanism,
  type GatewayProviderId,
  type Resource,
  type ResourceCategory,
} from './resourcesApi';

const parseLevels = (text: string) =>
  text
    .split(',')
    .map((level) => level.trim())
    .filter(Boolean);

const schema = z.object({
  name: z.string().trim().min(2, 'Enter at least 2 characters').max(80),
  description: z.string().trim().max(500),
  category: z.string().min(1),
  provider: z.string().trim().max(40),
  mechanism: z.string().min(1),
  gatewayProvider: z.string(),
  allowedModelsText: z.string(),
  githubOwner: z.string().trim(),
  githubRepo: z.string().trim(),
  requestsPerMinute: z.number().int().min(1, 'Enter at least 1').max(600, 'The maximum is 600'),
  dailyRequestLimit: z
    .number()
    .int()
    .min(1, 'Enter at least 1')
    .max(100000, 'The maximum is 100,000'),
  levelsText: z
    .string()
    .refine((text) => parseLevels(text).length > 0, 'Add at least one level, separated by commas'),
  maxDurationHours: z
    .number()
    .int()
    .min(1, 'Enter a duration')
    .max(24 * 365, 'The maximum is 365 days'),
  requiresApproval: z.boolean(),
  allowedDepartmentIds: z.array(z.string()),
});
type Form = z.infer<typeof schema>;

/** Only mechanisms KeyRelay can deliver today are offered. */
const SELECTABLE_MECHANISMS: AccessMechanism[] = ['vault', 'gateway', 'direct'];

interface Props {
  orgId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resource: Resource | null;
}

export function ResourceDialog({ orgId, open, onOpenChange, resource }: Props) {
  const { create, update } = useResourceMutations(orgId);
  const { data: departments = [] } = useDepartments(orgId);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    getValues,
    setValue,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: resource?.name ?? '',
      description: resource?.description ?? '',
      category: resource?.category ?? 'ai',
      provider: resource?.provider ?? '',
      mechanism: resource?.mechanism ?? 'gateway',
      gatewayProvider: resource?.gateway?.provider ?? 'gemini',
      allowedModelsText: resource?.gateway?.allowedModels.join(', ') ?? '',
      githubOwner: resource?.direct?.owner ?? '',
      githubRepo: resource?.direct?.repo ?? '',
      requestsPerMinute: resource?.gateway?.requestsPerMinute ?? 20,
      dailyRequestLimit: resource?.gateway?.dailyRequestLimit ?? 1000,
      levelsText:
        resource?.permissionLevels.join(', ') ??
        (resource?.mechanism === 'direct' ? 'pull, push' : 'read, write'),
      maxDurationHours: resource?.maxDurationHours ?? 24 * 7,
      requiresApproval: resource?.requiresApproval ?? true,
      allowedDepartmentIds: resource?.allowedDepartmentIds ?? [],
    },
  });

  const maxDurationHours = useWatch({ control, name: 'maxDurationHours' });
  const mechanism = useWatch({ control, name: 'mechanism' });

  // GitHub only knows "pull" and "push", so the level list follows the delivery method while it is
  // still one of the two defaults. Anything the admin typed themselves is left alone.
  useEffect(() => {
    if (resource) return;
    const current = getValues('levelsText').trim();
    const defaults = ['read, write', 'pull, push'];
    if (!defaults.includes(current)) return;
    setValue('levelsText', mechanism === 'direct' ? 'pull, push' : 'read, write');
  }, [mechanism, resource, getValues, setValue]);
  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const payload = {
      name: values.name,
      description: values.description,
      category: values.category as ResourceCategory,
      provider: values.provider || undefined,
      permissionLevels: parseLevels(values.levelsText),
      maxDurationHours: values.maxDurationHours,
      requiresApproval: values.requiresApproval,
      allowedDepartmentIds: values.allowedDepartmentIds,
    };
    const gatewaySettings = {
      allowedModels: parseLevels(values.allowedModelsText),
      requestsPerMinute: values.requestsPerMinute,
      dailyRequestLimit: values.dailyRequestLimit,
    };
    try {
      if (resource) {
        await update.mutateAsync({
          id: resource.id,
          ...payload,
          ...(resource.mechanism === 'gateway' ? { gateway: gatewaySettings } : {}),
        });
      } else {
        await create.mutateAsync({
          ...payload,
          mechanism: values.mechanism as AccessMechanism,
          ...(values.mechanism === 'direct'
            ? {
                direct: {
                  provider: 'github' as const,
                  owner: values.githubOwner,
                  repo: values.githubRepo,
                },
              }
            : {}),
          ...(values.mechanism === 'gateway'
            ? {
                gateway: {
                  provider: values.gatewayProvider as GatewayProviderId,
                  ...gatewaySettings,
                },
              }
            : {}),
        });
      }
      toast.success(resource ? 'Resource updated' : 'Resource added');
      onOpenChange(false);
    } catch (error) {
      // The API names the levels field `permissionLevels`; the form edits it as `levelsText`.
      const message = applyServerErrors<Form>(error, (field, problem) =>
        setError(field === ('permissionLevels' as string) ? 'levelsText' : field, problem),
      );
      setFormError(message);
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={resource ? `Edit ${resource.name}` : 'Add a resource'}
      description="People request access to resources. The policy sets what they can ask for."
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {formError && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger">
            {formError}
          </p>
        )}
        <Field label="Name" error={errors.name?.message}>
          <TextInput autoFocus {...register('name')} />
        </Field>
        <Field label="Description" error={errors.description?.message}>
          <TextArea rows={2} {...register('description')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category">
            <SelectInput {...register('category')}>
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label="Provider (optional)" error={errors.provider?.message}>
            <TextInput placeholder="e.g. Google" {...register('provider')} />
          </Field>
        </div>
        <Field
          label="How access is delivered"
          hint={resource ? 'The delivery method cannot be changed after creation.' : undefined}
        >
          <SelectInput disabled={Boolean(resource)} {...register('mechanism')}>
            {(resource ? [resource.mechanism] : SELECTABLE_MECHANISMS).map((mechanism) => (
              <option key={mechanism} value={mechanism}>
                {MECHANISM_LABELS[mechanism]}
              </option>
            ))}
          </SelectInput>
        </Field>

        {mechanism === 'direct' && (
          <fieldset className="flex flex-col gap-4 rounded-panel border border-border p-3">
            <legend className="px-1 text-[13px] font-medium">GitHub repository</legend>
            <p className="text-[13px] text-ink-muted">
              KeyRelay invites people as collaborators and removes them when access ends. Store a
              fine-grained token with Administration access to this repository as the credential.
              Allowed levels are pull (read) and push (write).
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Owner"
                error={errors.githubOwner?.message}
                hint="User or organization name."
              >
                <TextInput
                  disabled={Boolean(resource)}
                  spellCheck={false}
                  {...register('githubOwner')}
                />
              </Field>
              <Field label="Repository" error={errors.githubRepo?.message}>
                <TextInput
                  disabled={Boolean(resource)}
                  spellCheck={false}
                  {...register('githubRepo')}
                />
              </Field>
            </div>
          </fieldset>
        )}

        {mechanism === 'gateway' && (
          <fieldset className="flex flex-col gap-4 rounded-panel border border-border p-3">
            <legend className="px-1 text-[13px] font-medium">Gateway</legend>
            <Field
              label="Provider"
              hint={
                resource
                  ? 'The provider cannot be changed because the stored credential belongs to it.'
                  : 'The gateway forwards requests to this provider using your credential.'
              }
            >
              <SelectInput disabled={Boolean(resource)} {...register('gatewayProvider')}>
                {GATEWAY_PROVIDER_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field
              label="Allowed models (optional)"
              hint="Separate with commas. Leave empty to allow any model."
            >
              <TextInput
                placeholder="e.g. gemini-flash-latest"
                {...register('allowedModelsText')}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Requests per minute" error={errors.requestsPerMinute?.message}>
                <TextInput
                  type="number"
                  min={1}
                  {...register('requestsPerMinute', { valueAsNumber: true })}
                />
              </Field>
              <Field
                label="Requests per day"
                error={errors.dailyRequestLimit?.message}
                hint="Reviewers can lower this per person."
              >
                <TextInput
                  type="number"
                  min={1}
                  {...register('dailyRequestLimit', { valueAsNumber: true })}
                />
              </Field>
            </div>
          </fieldset>
        )}

        <fieldset className="flex flex-col gap-4 rounded-panel border border-border p-3">
          <legend className="px-1 text-[13px] font-medium">Access policy</legend>
          <Field
            label="Permission levels"
            error={errors.levelsText?.message}
            hint="From lowest to highest, separated by commas."
          >
            <TextInput {...register('levelsText')} />
          </Field>
          <Field label="Maximum duration" error={errors.maxDurationHours?.message}>
            <DurationInput
              value={maxDurationHours}
              onChange={(hours) =>
                setValue('maxDurationHours', hours, { shouldValidate: isSubmitted })
              }
            />
          </Field>
          <label className="flex items-start gap-2.5">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[var(--kr-accent)]"
              {...register('requiresApproval')}
            />
            <span>
              <span className="font-medium">Require approval</span>
              <span className="block text-[13px] text-ink-muted">
                Turn off to grant access immediately, within the limits above.
              </span>
            </span>
          </label>
          <div>
            <p className="mb-1.5 text-[13px] font-medium">Who can request it</p>
            <Controller
              control={control}
              name="allowedDepartmentIds"
              render={({ field }) => (
                <div className="flex flex-col gap-1.5">
                  <p className="text-[13px] text-ink-muted">
                    {field.value.length === 0
                      ? 'Everyone in the workspace.'
                      : 'Only the selected departments.'}
                  </p>
                  {departments.map((department) => (
                    <label key={department.id} className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--kr-accent)]"
                        checked={field.value.includes(department.id)}
                        onChange={() =>
                          field.onChange(
                            field.value.includes(department.id)
                              ? field.value.filter((id) => id !== department.id)
                              : [...field.value, department.id],
                          )
                        }
                      />
                      {department.name}
                    </label>
                  ))}
                </div>
              )}
            />
          </div>
        </fieldset>

        <div className="flex justify-end gap-2">
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" variant="primary" loading={isSubmitting}>
            {resource ? 'Save changes' : 'Add resource'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
