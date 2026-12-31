import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './Button';

interface ModalProps { open: boolean; title: string; onClose: () => void; children: ReactNode; busy?: boolean }

/** Accessible dialog: role=dialog, labelled, Escape closes, focus moves in and returns to the trigger. */
export function Modal({ open, title, onClose, children, busy = false }: ModalProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = panel.current?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])');
    (focusable ?? panel.current)?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, [open, busy, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/50 p-4 sm:items-center"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className="w-full max-w-md rounded-lg bg-paper-raised p-6 shadow-raised">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId}>{title}</h2>
          <button type="button" data-close aria-label="Close dialog" disabled={busy} onClick={onClose}
            className="rounded p-1 text-ink-faint hover:bg-paper-sunk disabled:opacity-50">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

interface ConfirmProps {
  open: boolean; title: string; message: ReactNode; confirmLabel: string; destructive?: boolean;
  busy?: boolean; onConfirm: () => void; onCancel: () => void; cancelLabel?: string;
}

/** Required for destructive actions (cancel order, deactivate product, sign out). */
export function ConfirmDialog({ open, title, message, confirmLabel, cancelLabel = 'Keep', destructive = false, busy = false, onConfirm, onCancel }: ConfirmProps) {
  return (
    <Modal open={open} title={title} onClose={onCancel} busy={busy}>
      <div className="text-ink-soft">{message}</div>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>{cancelLabel}</Button>
        <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} loading={busy}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}
