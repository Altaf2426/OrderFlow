import { Link } from 'react-router-dom';
import { buttonClass } from '../components/ui/Button';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg py-24 text-center">
      <h1>Page not found</h1>
      <p className="mt-2 text-ink-soft">The page you’re looking for doesn’t exist or has moved.</p>
      <Link to="/" className={buttonClass('primary', 'mt-6')}>Back to the shop</Link>
    </div>
  );
}
