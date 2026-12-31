import { useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { normalizeError, stockProblems, type StockProblem } from '../api/errors';
import { ordersApi } from '../api/orders';
import { useAuth } from '../auth/AuthContext';
import { Button, buttonClass } from '../components/ui/Button';
import { TextAreaField, TextField } from '../components/ui/Field';
import { EmptyState, ErrorState, InlineError, PageLoader } from '../components/ui/States';
import { CART_KEY, useCart } from '../hooks/useCart';
import { formatMoney } from '../utils/format';
import { finishAttempt, keyForAttempt } from '../utils/checkoutAttempt';
import { applyServerErrors } from '../utils/forms';
import { shippingSchema, type ShippingForm } from '../utils/schemas';

export function CheckoutPage() {
  const { user } = useAuth();
  const cart = useCart();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const inFlight = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problems, setProblems] = useState<StockProblem[]>([]);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<ShippingForm>({
    resolver: zodResolver(shippingSchema),
    defaultValues: { shippingName: user?.fullName ?? '', shippingAddress: '' },
  });

  const checkout = useMutation({
    // The key is derived from the attempt: same details => same key (safe retry), changed details => new key.
    mutationFn: (values: ShippingForm) => ordersApi.checkout(values, keyForAttempt(user!.id, values)),
    onSuccess: ({ order }) => {
      finishAttempt(user!.id);                         // attempt complete: the next checkout is a new logical attempt
      void qc.invalidateQueries({ queryKey: CART_KEY });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      navigate(`/orders/${order.id}/pay`, { replace: true });
    },
    onError: (e) => {
      const err = normalizeError(e);
      setProblems([]);
      if (err.code === 'INSUFFICIENT_STOCK' || err.code === 'PRODUCT_UNAVAILABLE') {
        setProblems(stockProblems(err));
        setMessage(err.code === 'PRODUCT_UNAVAILABLE'
          ? 'Some products are no longer available. Update your cart and try again.'
          : 'Some items are no longer available in the quantity you chose. Update your cart and try again.');
        void qc.invalidateQueries({ queryKey: CART_KEY });
      } else if (err.code === 'VALIDATION_FAILED') {
        if (!applyServerErrors(err, setError, ['shippingName', 'shippingAddress'])) setMessage(err.message);
      } else if (err.code === 'IDEMPOTENCY_KEY_REUSED') {
        finishAttempt(user!.id);
        setMessage('That attempt could not be matched. Please place the order again.');
      } else if (err.isNetwork) {
        // Same key is kept: pressing the button again is safe even if the first request reached the server.
        setMessage(`${err.message} Your order will not be duplicated if you try again.`);
      } else {
        setMessage(err.message);
      }
    },
  });

  const onSubmit = handleSubmit((values) => {
    if (inFlight.current) return;                      // synchronous guard: closes the gap before React re-renders the disabled button
    inFlight.current = true;
    setMessage(null);
    checkout.mutate(values, { onSettled: () => { inFlight.current = false; } });
  });

  if (cart.isPending) return <PageLoader label="Loading your cart…" />;
  if (cart.isError) return <ErrorState error={cart.error} onRetry={() => void cart.refetch()} />;
  if (cart.data.items.length === 0 && !checkout.isPending) {
    return <EmptyState title="Nothing to check out" message="Your cart is empty." action={<Link to="/" className={buttonClass()}>Browse products</Link>} />;
  }

  return (
    <div>
      <h1>Checkout</h1>
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_340px]">
        <form onSubmit={onSubmit} noValidate className="space-y-4" aria-label="Delivery details">
          <h2>Delivery details</h2>
          {message && (
            <div role="alert" className="rounded-md border border-danger/30 bg-danger-tint px-3 py-2 text-sm text-danger">
              <p>{message}</p>
              {problems.length > 0 && (
                <ul className="mt-2 list-disc pl-5">
                  {problems.map((p) => (
                    <li key={p.productId}>{p.name}: {p.available === 0 ? 'unavailable' : `only ${p.available} available`} (you asked for {p.requested})</li>
                  ))}
                </ul>
              )}
              {problems.length > 0 && <Link to="/cart" className="mt-2 inline-block font-medium underline">Review your cart</Link>}
            </div>
          )}
          <TextField label="Recipient name" autoComplete="name" error={errors.shippingName?.message} {...register('shippingName')} />
          <TextAreaField label="Delivery address" rows={4} autoComplete="street-address" error={errors.shippingAddress?.message}
            hint="Street, city, postal code and country." {...register('shippingAddress')} />
          <p className="text-sm text-ink-soft">You’ll pay on the next step. Payments in OrderFlow are simulated; no card details are requested.</p>
          <Button type="submit" loading={checkout.isPending} disabled={cart.data.hasIssues}>Place order</Button>
          {cart.data.hasIssues && <InlineError>Fix the items flagged in your cart before placing the order.</InlineError>}
        </form>

        <aside aria-label="Order summary" className="h-fit rounded-lg border border-line bg-paper-raised p-5 shadow-raised">
          <h2 className="mb-3">Order summary</h2>
          <ul className="space-y-2 text-sm">
            {cart.data.items.map((i) => (
              <li key={i.productId} className="flex justify-between gap-3"><span>{i.quantity} × {i.name}</span><span>{formatMoney(i.lineTotal)}</span></li>
            ))}
          </ul>
          <div className="mt-4 flex justify-between border-t border-line pt-3 text-base font-semibold"><span>Estimated total</span><span>{formatMoney(cart.data.estimatedTotal)}</span></div>
          <p className="mt-2 text-xs text-ink-faint">The final total is calculated by the server when the order is placed.</p>
        </aside>
      </div>
    </div>
  );
}
