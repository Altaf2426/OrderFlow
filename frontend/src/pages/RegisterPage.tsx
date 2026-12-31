import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { normalizeError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/Field';
import { InlineError } from '../components/ui/States';
import { applyServerErrors } from '../utils/forms';
import { registerSchema, type RegisterForm } from '../utils/schemas';

export function RegisterPage() {
  const { register: signUp, status } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, setError: setFieldError, formState: { errors, isSubmitting } } =
    useForm<RegisterForm>({ resolver: zodResolver(registerSchema) });

  if (status === 'authenticated') return <Navigate to="/" replace />;

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      await signUp({ email: values.email, password: values.password, fullName: values.fullName });
      navigate('/', { replace: true });
    } catch (e) {
      const err = normalizeError(e);
      if (err.code === 'EMAIL_TAKEN') setFieldError('email', { type: 'server', message: 'An account with this email already exists. Try signing in instead.' });
      else if (!applyServerErrors(err, setFieldError, ['email', 'password', 'fullName'])) setError(err.message);
    }
  });

  return (
    <div className="mx-auto max-w-sm">
      <h1>Create your account</h1>
      <p className="mt-1 text-ink-soft">It takes a minute. You’ll be signed in right away.</p>
      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        {error && <InlineError>{error}</InlineError>}
        <TextField label="Full name" autoComplete="name" error={errors.fullName?.message} {...register('fullName')} />
        <TextField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <TextField label="Password" type="password" autoComplete="new-password" hint="At least 8 characters, with a letter and a digit." error={errors.password?.message} {...register('password')} />
        <TextField label="Confirm password" type="password" autoComplete="new-password" error={errors.confirmPassword?.message} {...register('confirmPassword')} />
        <Button type="submit" className="w-full" loading={isSubmitting}>Create account</Button>
      </form>
      <p className="mt-5 text-sm text-ink-soft">Already registered? <Link to="/login" className="font-medium text-brand underline">Sign in</Link></p>
    </div>
  );
}
