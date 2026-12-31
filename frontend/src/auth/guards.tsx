import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { buttonClass } from '../components/ui/Button';
import { PageLoader } from '../components/ui/States';
import type { Role } from '../api/types';
import { useAuth } from './AuthContext';

/** Routes that need a signed-in user. Real authentication only: no bypass, no fake user. */
export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <PageLoader label="Checking your session…" />;
  if (status === 'anonymous') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

export function ForbiddenView() {
  return (
    <div role="alert" className="mx-auto max-w-lg py-24 text-center">
      <h1>You don’t have access to this page</h1>
      <p className="mt-2 text-ink-soft">This area is only for administrators. If you think this is a mistake, ask an administrator to check your role.</p>
      <Link to="/" className={buttonClass('primary', 'mt-6')}>Back to the shop</Link>
    </div>
  );
}

/** UI-level role gate. It only improves UX; the backend enforces the real rule on every /api/admin call. */
export function RequireRole({ role }: { role: Role }) {
  const { user } = useAuth();
  if (user?.role !== role) return <ForbiddenView />;
  return <Outlet />;
}
