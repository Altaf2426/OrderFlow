import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { useConfig } from '../../config/ConfigContext';
import { useCart } from '../../hooks/useCart';

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded px-2 py-1 text-sm font-medium ${isActive ? 'text-brand' : 'text-ink-soft hover:text-ink'}`;

export function AppLayout() {
  const { user, status } = useAuth();
  const cart = useCart();
  const config = useConfig();
  const count = cart.data?.totalQuantity ?? 0;

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <header className="border-b border-line bg-paper-raised">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
          <Link to="/" className="flex items-baseline gap-1 text-lg font-semibold tracking-tight text-ink">
            <span className="rounded-sm bg-brand px-1.5 py-0.5 text-white">Order</span>Flow
          </Link>
          <nav aria-label="Main" className="flex flex-wrap items-center gap-1">
            <NavLink to="/" end className={linkClass}>Shop</NavLink>
            {status === 'authenticated' && <NavLink to="/orders" className={linkClass}>My orders</NavLink>}
            {user?.role === 'ADMIN' && <NavLink to="/admin" className={linkClass}>Admin</NavLink>}
            <NavLink to="/cart" className={linkClass}>
              Cart{status === 'authenticated' && count > 0 && (
                <span aria-label={`${count} items in cart`} className="ml-1.5 rounded-full bg-brand px-1.5 py-0.5 text-xs text-white">{count}</span>
              )}
            </NavLink>
            {status === 'authenticated'
              ? <NavLink to="/account" className={linkClass}>{user?.fullName.split(' ')[0] ?? 'Account'}</NavLink>
              : <NavLink to="/login" className={linkClass}>Sign in</NavLink>}
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>
      <footer className="border-t border-line py-5 text-center text-xs text-ink-faint">
        OrderFlow{config.paymentSimulated ? ' demo · payments are simulated and no card details are ever collected' : ''}
      </footer>
    </div>
  );
}
