import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { normalizeError } from '../api/errors';
import { ordersApi } from '../api/orders';
import type { PaymentScenario } from '../api/types';
import { OrderStatusBadge } from '../components/ui/Badge';
import { Button, buttonClass } from '../components/ui/Button';
import { useConfig } from '../config/ConfigContext';
import { ErrorState, PageLoader, Spinner } from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import { formatMoney } from '../utils/format';

export function PaymentPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const config = useConfig();
  const inFlight = useRef(false);
  const [scenario, setScenario] = useState<PaymentScenario>('APPROVE');
  const orderQuery = useQuery({ queryKey: ['order', id], queryFn: () => ordersApi.get(id), enabled: Number.isFinite(id) });

  const pay = useMutation({
    mutationFn: () => ordersApi.pay(id, scenario),
    onSuccess: (order) => {
      qc.setQueryData(['order', id], order);          // the backend's answer is the truth; nothing is decided here
      void qc.invalidateQueries({ queryKey: ['orders'] });
      if (order.payment?.status === 'SUCCEEDED') navigate(`/orders/${id}/confirmation`, { replace: true });
    },
    onError: (e) => {
      const err = normalizeError(e);
      toast.error(err.message);
      if (err.code === 'INVALID_ORDER_STATE' || err.isNotFound) void qc.invalidateQueries({ queryKey: ['order', id] });   // our copy was stale
    },
  });

  const onPay = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    pay.mutate(undefined, { onSettled: () => { inFlight.current = false; } });
  };

  if (orderQuery.isPending) return <PageLoader label="Loading your order…" />;
  if (orderQuery.isError) return <ErrorState error={orderQuery.error} onRetry={() => void orderQuery.refetch()} />;
  const order = orderQuery.data;

  if (order.status === 'PAID' || order.status === 'SHIPPED' || order.status === 'DELIVERED') return <Navigate to={`/orders/${id}/confirmation`} replace />;

  if (!order.canPay) {
    return (
      <div className="mx-auto max-w-lg py-12 text-center">
        <h1>This order can’t be paid</h1>
        <p className="mt-2 text-ink-soft">Order {order.reference} is <OrderStatusBadge status={order.status} />.</p>
        <Link to={`/orders/${id}`} className={buttonClass('primary', 'mt-6')}>View order</Link>
      </div>
    );
  }

  const failed = order.status === 'PAYMENT_FAILED' && order.payment?.status === 'FAILED';

  return (
    <div className="mx-auto max-w-lg">
      <h1>Pay for order {order.reference}</h1>
      {config.paymentSimulated && (
        <p role="note" className="mt-3 rounded-md border border-brand/30 bg-brand-tint px-3 py-2 text-sm text-brand-dark">
          <strong>Simulated payment.</strong> No card is charged and no card details are collected. The result comes from the OrderFlow server.
        </p>
      )}

      {failed && !pay.isPending && (
        <div role="alert" className="mt-4 rounded-md border border-danger/30 bg-danger-tint px-4 py-3 text-danger">
          <p className="font-medium">Payment was declined</p>
          <p className="text-sm">{order.payment?.failureReason ?? 'The simulated gateway declined this attempt.'}</p>
          <p className="mt-1 text-sm text-ink-soft">Your items are still reserved. You can try again (attempt {order.payment!.attempts + 1}).</p>
        </div>
      )}

      <div className="mt-6 rounded-lg border border-line bg-paper-raised p-5 shadow-raised">
        <div className="flex items-baseline justify-between"><span className="text-ink-soft">Amount due</span><span className="text-2xl font-semibold">{formatMoney(order.totalAmount)}</span></div>

        <fieldset className="mt-5" disabled={pay.isPending}>
          <legend className="text-sm font-medium">Demo control: what should the simulated gateway return?</legend>
          <div className="mt-2 space-y-2">
            {config.paymentScenarios.map((s) => (
              <label key={s.value} className="flex cursor-pointer items-start gap-3 rounded-md border border-line p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-tint">
                <input type="radio" name="scenario" value={s.value} checked={scenario === s.value} onChange={() => setScenario(s.value as PaymentScenario)} className="mt-1" />
                <span><span className="font-medium">{s.label}</span><span className="block text-sm text-ink-soft">{s.description}</span></span>
              </label>
            ))}
          </div>
        </fieldset>

        {pay.isPending && (
          <p role="status" className="mt-4 flex items-center gap-2 text-ink-soft"><Spinner size="sm" /> Processing simulated payment…</p>
        )}
        <Button className="mt-5 w-full" onClick={onPay} loading={pay.isPending}>
          {failed ? 'Try payment again' : `Pay ${formatMoney(order.totalAmount)}${config.paymentSimulated ? ' (simulated)' : ''}`}
        </Button>
      </div>

      <p className="mt-4 text-sm text-ink-soft">
        Changed your mind? <Link to={`/orders/${id}`} className="font-medium text-brand underline">Open the order to cancel it</Link>.
        {order.reservationExpiresAt && ` Unpaid orders are released automatically after ${config.reservationTtlMinutes} minutes.`}
      </p>
    </div>
  );
}
