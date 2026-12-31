import type { Availability, OrderStatus, PaymentStatus } from '../../api/types';
import { statusLabel } from '../../utils/format';

type Tone = 'neutral' | 'good' | 'warn' | 'danger' | 'brand';
const tones: Record<Tone, string> = {
  neutral: 'bg-paper-sunk text-ink-soft',
  good: 'bg-good-tint text-good',
  warn: 'bg-warn-tint text-warn',
  danger: 'bg-danger-tint text-danger',
  brand: 'bg-brand-tint text-brand-dark',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

const orderTone: Record<OrderStatus, Tone> = {
  PENDING_PAYMENT: 'warn', PAYMENT_FAILED: 'danger', PAID: 'brand', SHIPPED: 'brand', DELIVERED: 'good', CANCELLED: 'neutral',
};
export const OrderStatusBadge = ({ status }: { status: OrderStatus }) => <Badge tone={orderTone[status]}>{statusLabel(status)}</Badge>;

const payTone: Record<PaymentStatus, Tone> = { SUCCEEDED: 'good', FAILED: 'danger', REFUNDED: 'neutral' };
export const PaymentStatusBadge = ({ status }: { status: PaymentStatus }) => <Badge tone={payTone[status]}>{statusLabel(status)}</Badge>;

const availTone: Record<Availability, Tone> = { IN_STOCK: 'good', LOW_STOCK: 'warn', OUT_OF_STOCK: 'danger', UNAVAILABLE: 'neutral' };
const availText: Record<Availability, string> = { IN_STOCK: 'In stock', LOW_STOCK: 'Low stock', OUT_OF_STOCK: 'Out of stock', UNAVAILABLE: 'Unavailable' };
export const AvailabilityBadge = ({ availability, quantity }: { availability: Availability; quantity?: number }) => (
  <Badge tone={availTone[availability]}>
    {availText[availability]}{availability === 'LOW_STOCK' && quantity !== undefined ? ` · ${quantity} left` : ''}
  </Badge>
);
