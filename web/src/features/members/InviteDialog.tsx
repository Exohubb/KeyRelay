/**
 * Dialog for inviting a person. After creation it shows the one-time invitation link,
 * because email delivery is not implemented and the admin shares the link directly.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, SelectInput, TextInput } from '@/components/ui/Field';
import type { Role } from '@/features/auth/authApi';
import { useDepartments } from '@/features/departments/departmentsApi';
import { applyServerErrors } from '@/lib/formErrors';
import { useInvitationMutations } from './membersApi';

const schema = z.object({
  email: z.email('Enter a valid email address'),
  role: z.enum(['employee', 'manager', 'admin']),
  departmentId: z.string(),
});
type Form = z.infer<typeof schema>;

export function InviteDialog({
  orgId,
  open,
  onOpenChange,
}: {
  orgId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { create } = useInvitationMutations(orgId);
  const { data: departments = [] } = useDepartments(orgId);
  const [formError, setFormError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { role: 'employee', departmentId: '' },
  });

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      reset();
      setInviteUrl(null);
      setFormError(null);
      setCopied(false);
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const invitation = await create.mutateAsync({
        email: values.email,
        role: values.role as Role,
        departmentId: values.departmentId || null,
      });
      setInviteUrl(invitation.inviteUrl);
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
    }
  });

  const copyLink = async () => {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title={inviteUrl ? 'Invitation created' : 'Invite someone'}
      description={
        inviteUrl
          ? 'Email delivery is not set up yet. Send this link to the invitee yourself. It is shown only once and expires in 7 days.'
          : 'They will join with the role you choose. The invitation only works for this email address.'
      }
    >
      {inviteUrl ? (
        <div className="flex flex-col gap-3">
          <code className="block rounded-control border border-border bg-subtle p-2 font-mono text-[13px] break-all">
            {inviteUrl}
          </code>
          <div className="flex justify-end gap-2">
            <Button onClick={() => void copyLink()}>
              {copied ? (
                <Check className="size-4" aria-hidden />
              ) : (
                <Copy className="size-4" aria-hidden />
              )}
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            <Button variant="primary" onClick={() => close(false)}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          {formError && (
            <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger">
              {formError}
            </p>
          )}
          <Field label="Email" error={errors.email?.message}>
            <TextInput type="email" autoComplete="off" {...register('email')} />
          </Field>
          <Field label="Role" error={errors.role?.message}>
            <SelectInput {...register('role')}>
              <option value="employee">Employee</option>
              <option value="manager">Manager</option>
              <option value="admin">Admin</option>
            </SelectInput>
          </Field>
          <Field label="Department (optional)">
            <SelectInput {...register('departmentId')}>
              <option value="">No department</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </SelectInput>
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => close(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={isSubmitting}>
              Create invitation
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
