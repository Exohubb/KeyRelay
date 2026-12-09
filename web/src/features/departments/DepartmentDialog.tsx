/**
 * Create or edit a department and choose its managers.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, TextInput } from '@/components/ui/Field';
import { useManagerCandidates } from '@/features/members/membersApi';
import { applyServerErrors } from '@/lib/formErrors';
import { useDepartmentMutations, type Department } from './departmentsApi';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter at least 2 characters').max(60),
  managerIds: z.array(z.string()),
});
type Form = z.infer<typeof schema>;

interface Props {
  orgId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  department: Department | null;
}

export function DepartmentDialog({ orgId, open, onOpenChange, department }: Props) {
  const { create, update } = useDepartmentMutations(orgId);
  const { data: candidates = [] } = useManagerCandidates(orgId, open);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { name: department?.name ?? '', managerIds: department?.managerIds ?? [] },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      if (department) await update.mutateAsync({ id: department.id, ...values });
      else await create.mutateAsync(values);
      onOpenChange(false);
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={department ? 'Edit department' : 'New department'}
      description="Managers review access requests from the people in this department."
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
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-[13px] font-medium">Managers</legend>
          {candidates.length === 0 ? (
            <p className="text-ink-muted">
              No managers yet. Invite someone with the Manager role, or promote a member, then
              assign them here.
            </p>
          ) : (
            <Controller
              control={control}
              name="managerIds"
              render={({ field }) => (
                <div className="flex max-h-48 flex-col overflow-y-auto rounded-control border border-border">
                  {candidates.map((candidate) => {
                    const checked = field.value.includes(candidate.userId);
                    return (
                      <label
                        key={candidate.userId}
                        className="flex cursor-pointer items-center gap-2.5 border-b border-border px-3 py-2 last:border-0 hover:bg-subtle"
                      >
                        <input
                          type="checkbox"
                          className="size-4 accent-[var(--kr-accent)]"
                          checked={checked}
                          onChange={() =>
                            field.onChange(
                              checked
                                ? field.value.filter((id) => id !== candidate.userId)
                                : [...field.value, candidate.userId],
                            )
                          }
                        />
                        <span className="flex-1">{candidate.name}</span>
                        <span className="text-[13px] text-ink-muted capitalize">
                          {candidate.role}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            />
          )}
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" variant="primary" loading={isSubmitting}>
            {department ? 'Save changes' : 'Create department'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
