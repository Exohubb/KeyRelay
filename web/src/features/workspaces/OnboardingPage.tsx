/**
 * Creates the user's first workspace (or an additional one). People who were invited
 * join through their invitation link instead.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Field';
import { SESSION_KEY, useSession } from '@/features/auth/useSession';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { applyServerErrors } from '@/lib/formErrors';
import { createWorkspace } from './workspaceApi';

const schema = z.object({ name: z.string().trim().min(2, 'Enter at least 2 characters').max(80) });
type Form = z.infer<typeof schema>;

export function OnboardingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const [formError, setFormError] = useState<string | null>(null);
  const hasWorkspace = (session?.workspaces.length ?? 0) > 0;
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Form>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async ({ name }) => {
    setFormError(null);
    try {
      const workspace = await createWorkspace(name);
      await queryClient.invalidateQueries({ queryKey: SESSION_KEY });
      navigate(`/w/${workspace.id}`, { replace: true });
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
    }
  });

  return (
    <AuthLayout
      title={
        hasWorkspace
          ? 'New workspace'
          : `Welcome${session ? `, ${session.user.name.split(' ')[0]}` : ''}`
      }
      subtitle="A workspace holds your team, resources and access policies. You become its admin."
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {formError && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger">
            {formError}
          </p>
        )}
        <Field
          label="Workspace name"
          error={errors.name?.message}
          hint="Usually your company or team name."
        >
          <TextInput autoFocus {...register('name')} />
        </Field>
        <Button type="submit" variant="primary" loading={isSubmitting}>
          Create workspace
        </Button>
      </form>
      <p className="text-ink-muted">
        Joining an existing team? Open the invitation link your admin sent you.
      </p>
    </AuthLayout>
  );
}
