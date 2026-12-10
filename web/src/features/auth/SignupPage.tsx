/**
 * Account creation page.
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Field';
import { applyServerErrors } from '@/lib/formErrors';
import { signUp } from './authApi';
import { AuthLayout } from './AuthLayout';
import { signUpFormSchema, type SignUpForm } from './credentialForm';
import { useSession, useSetSession } from './useSession';

export function SignupPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const setSession = useSetSession();
  const { data: session } = useSession();
  const [formError, setFormError] = useState<string | null>(null);
  const redirectTo = (location.state as { from?: string } | null)?.from ?? '/home';
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignUpForm>({ resolver: zodResolver(signUpFormSchema) });

  if (session) return <Navigate to={redirectTo} replace />;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      setSession(await signUp(values));
      navigate(redirectTo, { replace: true });
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
    }
  });

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Use your work email so invitations can find you."
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {formError && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger">
            {formError}
          </p>
        )}
        <Field label="Full name" error={errors.name?.message}>
          <TextInput autoComplete="name" {...register('name')} />
        </Field>
        <Field label="Work email" error={errors.email?.message}>
          <TextInput type="email" autoComplete="email" {...register('email')} />
        </Field>
        <Field label="Password" error={errors.password?.message} hint="At least 10 characters.">
          <TextInput type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Button type="submit" variant="primary" loading={isSubmitting}>
          Create account
        </Button>
      </form>
      <p className="text-ink-muted">
        Already have an account?{' '}
        <Link
          to="/login"
          state={location.state}
          className="font-medium text-accent hover:underline"
        >
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
