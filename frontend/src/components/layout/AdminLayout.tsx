import { NavLink, Outlet } from 'react-router-dom';

const item = ({ isActive }: { isActive: boolean }) =>
  `block rounded-md px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand-tint text-brand-dark' : 'text-ink-soft hover:bg-paper-sunk'}`;

export function AdminLayout() {
  return (
    <div className="grid gap-8 md:grid-cols-[200px_1fr]">
      <nav aria-label="Admin" className="flex gap-1 overflow-x-auto md:flex-col">
        <NavLink to="/admin" end className={item}>Overview</NavLink>
        <NavLink to="/admin/products" className={item}>Products &amp; stock</NavLink>
        <NavLink to="/admin/orders" className={item}>Orders</NavLink>
      </nav>
      <section className="min-w-0"><Outlet /></section>
    </div>
  );
}
