import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Spinner } from './States';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

const base =
  'inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55';
const variants: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-dark',
  secondary: 'border border-line-strong bg-paper-raised text-ink hover:bg-paper-sunk',
  danger: 'bg-danger text-white hover:bg-[#8f1b12]',
  ghost: 'text-ink-soft hover:bg-paper-sunk',
};

/** Class string for elements that must look like a button but are links. */
export const buttonClass = (variant: ButtonVariant = 'primary', extra = ''): string => `${base} ${variants[variant]} ${extra}`;

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = 'primary', loading = false, disabled, className = '', children, type = 'button', ...rest }, ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined}
      className={buttonClass(variant, className)} {...rest}>
      {loading && <Spinner size="sm" />}
      {children}
    </button>
  );
});
