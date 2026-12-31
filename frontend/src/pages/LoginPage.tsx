import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { normalizeError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/Field';
import { InlineError } from '../components/ui/States';
import { loginSchema, type LoginForm } from '../utils/schemas';

export function LoginPage() {
  const { login, status, sessionExpired } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  if (status === 'authenticated') return <Navigate to={from} replace />;

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      await login(values);
      navigate(from, { replace: true });
    } catch (e) {
      setError(normalizeError(e).message);
    }
  });

  return (
    <div className="mx-auto max-w-sm">
      <h1>Sign in</h1>
      <p className="mt-1 text-ink-soft">Welcome back. Sign in to see your cart and orders.</p>
      {sessionExpired && <div role="status" className="mt-4 rounded-md border border-warn/30 bg-warn-tint px-3 py-2 text-sm text-warn">Your session has ended. Please sign in again.</div>}
      <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
        {error && <InlineError>{error}</InlineError>}
        <TextField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <TextField label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
        <Button type="submit" className="w-full" loading={isSubmitting}>Sign in</Button>
      </form>
      <p className="mt-5 text-sm text-ink-soft">New here? <Link to="/register" className="font-medium text-brand underline">Create an account</Link></p>
    </div>
  );
}
