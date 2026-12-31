import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Button, buttonClass } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';

export function AccountPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  if (!user) return null;

  return (
    <div className="mx-auto max-w-lg">
      <h1>Your account</h1>
      <dl className="mt-6 divide-y divide-line rounded-lg border border-line bg-paper-raised text-sm">
        <div className="flex justify-between px-4 py-3"><dt className="text-ink-faint">Name</dt><dd className="font-medium">{user.fullName}</dd></div>
        <div className="flex justify-between px-4 py-3"><dt className="text-ink-faint">Email</dt><dd className="font-medium">{user.email}</dd></div>
        <div className="flex justify-between px-4 py-3"><dt className="text-ink-faint">Role</dt><dd className="font-medium">{user.role === 'ADMIN' ? 'Administrator' : 'Customer'}</dd></div>
      </dl>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link to="/orders" className={buttonClass('secondary')}>My orders</Link>
        {user.role === 'ADMIN' && <Link to="/admin" className={buttonClass('secondary')}>Admin area</Link>}
        <Button variant="danger" onClick={() => setConfirming(true)}>Sign out</Button>
      </div>
      <ConfirmDialog open={confirming} title="Sign out?" message="You’ll need to sign in again to see your cart and orders."
        confirmLabel="Sign out" cancelLabel="Stay signed in" destructive onCancel={() => setConfirming(false)}
        onConfirm={() => { logout(); toast.info('You’ve been signed out.'); navigate('/', { replace: true }); }} />
    </div>
  );
}
