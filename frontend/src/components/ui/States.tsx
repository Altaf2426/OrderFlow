import type { ReactNode } from 'react';
import { ApiError, normalizeError } from '../../api/errors';

export function Spinner({ size = 'md', label }: { size?: 'sm' | 'md'; label?: string }) {
  const dim = size === 'sm' ? 'h-4 w-4 border-2' : 'h-6 w-6 border-[3px]';
  return (
    <span role={label ? 'status' : undefined} aria-label={label} className="inline-flex items-center">
      <span aria-hidden="true" className={`${dim} inline-block animate-spin rounded-full border-current border-t-transparent`} />
    </span>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded bg-paper-sunk ${className}`} />;
}

export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-24 text-ink-soft" role="status">
      <Spinner /> <span>{label}</span>
    </div>
  );
}

export function EmptyState({ title, message, action }: { title: string; message?: string; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong bg-paper-raised px-6 py-14 text-center">
      <h2 className="text-ink">{title}</h2>
      {message && <p className="mx-auto mt-1 max-w-md text-ink-soft">{message}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

/** Retryable error panel. Shows only the normalized, customer-safe message. */
export function ErrorState({ error, onRetry, title }: { error: unknown; onRetry?: () => void; title?: string }) {
  const err: ApiError = normalizeError(error);
  const heading = title ?? (err.isNetwork ? 'You appear to be offline' : err.isForbidden ? 'Not allowed' : err.isNotFound ? 'Not found' : 'We couldn’t load this');
  return (
    <div role="alert" className="rounded-lg border border-danger/30 bg-danger-tint px-6 py-10 text-center">
      <h2 className="text-danger">{heading}</h2>
      <p className="mx-auto mt-1 max-w-md text-ink-soft">{err.message}</p>
      {onRetry && !err.isForbidden && !err.isNotFound && (
        <button type="button" onClick={onRetry}
          className="mt-5 rounded-md border border-danger/40 bg-paper-raised px-4 py-2 text-sm font-medium text-danger hover:bg-white">
          Try again
        </button>
      )}
    </div>
  );
}

export function InlineError({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-md border border-danger/30 bg-danger-tint px-3 py-2 text-sm text-danger">{children}</p>;
}
