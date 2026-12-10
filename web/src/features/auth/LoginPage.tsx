/**
 * Sign-in page. Redirects to where the user was headed (for example an invitation link).
 */
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Field';
import { applyServerErrors } from '@/lib/formErrors';
import { signIn } from './authApi';
import { AuthLayout } from './AuthLayout';
import { signInFormSchema, type SignInForm } from './credentialForm';
import { useSession, useSetSession } from './useSession';

export function LoginPage() {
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
  } = useForm<SignInForm>({ resolver: zodResolver(signInFormSchema) });

  if (session) return <Navigate to={redirectTo} replace />;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      setSession(await signIn(values));
      navigate(redirectTo, { replace: true });
    } catch (error) {
      setFormError(applyServerErrors(error, setError));
    }
  });

  return (
    <AuthLayout title="Sign in" subtitle="Welcome back to KeyRelay.">
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {formError && (
          <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger">
            {formError}
          </p>
        )}
        <Field label="Email" error={errors.email?.message}>
          <TextInput type="email" autoComplete="email" {...register('email')} />
        </Field>
        <Field label="Password" error={errors.password?.message}>
          <TextInput type="password" autoComplete="current-password" {...register('password')} />
        </Field>
        <Button type="submit" variant="primary" loading={isSubmitting}>
          Sign in
        </Button>
      </form>
      <p className="text-ink-muted">
        New to KeyRelay?{' '}
        <Link
          to="/signup"
          state={location.state}
          className="font-medium text-accent hover:underline"
        >
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
