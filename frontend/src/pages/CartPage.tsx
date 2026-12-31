import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { CartIssue, CartItem } from '../api/types';
import { Badge } from '../components/ui/Badge';
import { Button, buttonClass } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/Modal';
import { EmptyState, ErrorState, PageLoader } from '../components/ui/States';
import { ProductTile } from '../components/ui/ProductTile';
import { useConfig } from '../config/ConfigContext';
import { useCart, useCartActions } from '../hooks/useCart';
import { formatMoney } from '../utils/format';

const issueText: Record<CartIssue, string> = {
  PRODUCT_UNAVAILABLE: 'No longer available. Remove it to continue.',
  OUT_OF_STOCK: 'Out of stock right now. Remove it or come back later.',
  INSUFFICIENT_STOCK: 'Not enough stock for this quantity.',
};

export function CartPage() {
  const cart = useCart();
  const { setQuantity, remove, clear } = useCartActions();
  const [confirmClear, setConfirmClear] = useState(false);

  if (cart.isPending) return <PageLoader label="Loading your cart…" />;
  if (cart.isError) return <ErrorState error={cart.error} onRetry={() => void cart.refetch()} />;
  const data = cart.data;
  const mutating = setQuantity.isPending || remove.isPending || clear.isPending;

  if (data.items.length === 0) {
    return <EmptyState title="Your cart is empty" message="Add something from the shop and it will show up here."
      action={<Link to="/" className={buttonClass()}>Browse products</Link>} />;
  }

  return (
    <div>
      <div className="mb-6 flex items-end justify-between gap-4">
        <h1>Your cart</h1>
        <Button variant="ghost" onClick={() => setConfirmClear(true)} disabled={mutating}>Clear cart</Button>
      </div>
      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <ul className="divide-y divide-line rounded-lg border border-line bg-paper-raised">
          {data.items.map((item) => (
            <CartRow key={item.productId} item={item} busy={mutating}
              onQuantity={(quantity) => setQuantity.mutate({ productId: item.productId, quantity })}
              onRemove={() => remove.mutate(item.productId)} />
          ))}
        </ul>
        <aside className="h-fit rounded-lg border border-line bg-paper-raised p-5 shadow-raised" aria-label="Order summary">
          <h2 className="mb-3">Summary</h2>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-ink-soft">Items</dt><dd>{data.totalQuantity}</dd></div>
            <div className="flex justify-between text-base font-semibold"><dt>Estimated total</dt><dd>{formatMoney(data.estimatedTotal)}</dd></div>
          </dl>
          <p className="mt-2 text-xs text-ink-faint">This is an estimate. Prices and stock are confirmed by the server when you place the order.</p>
          {data.hasIssues && <p role="alert" className="mt-3 rounded-md bg-warn-tint px-3 py-2 text-sm text-warn">Some items need attention before you can check out.</p>}
          {data.hasIssues
            ? <Button className="mt-4 w-full" disabled>Proceed to checkout</Button>
            : <Link to="/checkout" className={buttonClass('primary', 'mt-4 w-full')}>Proceed to checkout</Link>}
        </aside>
      </div>

      <ConfirmDialog open={confirmClear} title="Clear your cart?" message="All items will be removed from your cart."
        confirmLabel="Clear cart" cancelLabel="Keep items" destructive busy={clear.isPending}
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => clear.mutate(undefined, { onSettled: () => setConfirmClear(false) })} />
    </div>
  );
}

function CartRow({ item, busy, onQuantity, onRemove }: { item: CartItem; busy: boolean; onQuantity: (q: number) => void; onRemove: () => void }) {
  const { maxLineQuantity } = useConfig();
  return (
    <li className="flex flex-wrap items-center gap-4 p-4">
      <ProductTile name={item.name} category={item.sku} className="h-14 w-14 shrink-0 rounded-md text-base" />
      <div className="min-w-[160px] flex-1">
        <Link to={`/products/${item.productId}`} className="font-medium hover:text-brand">{item.name}</Link>
        <div className="text-sm text-ink-faint">{formatMoney(item.unitPrice)} each</div>
        {item.issue && (
          <div role="alert" className="mt-1 flex flex-wrap items-center gap-2 text-sm text-warn">
            <Badge tone="warn">{item.issue === 'INSUFFICIENT_STOCK' ? `Only ${item.availableQuantity} left` : 'Unavailable'}</Badge>
            <span>{issueText[item.issue]}</span>
          </div>
        )}
      </div>
      <div className="flex items-center gap-1" role="group" aria-label={`Quantity of ${item.name}`}>
        <Button variant="secondary" className="h-8 w-8 !px-0" disabled={busy || item.quantity <= 1} onClick={() => onQuantity(item.quantity - 1)} aria-label={`Decrease quantity of ${item.name}`}>−</Button>
        <span className="w-8 text-center" aria-live="polite">{item.quantity}</span>
        <Button variant="secondary" className="h-8 w-8 !px-0" disabled={busy || item.quantity >= maxLineQuantity} onClick={() => onQuantity(item.quantity + 1)} aria-label={`Increase quantity of ${item.name}`}>+</Button>
      </div>
      <div className="w-24 text-right font-medium">{formatMoney(item.lineTotal)}</div>
      <Button variant="ghost" disabled={busy} onClick={onRemove} aria-label={`Remove ${item.name} from cart`}>Remove</Button>
    </li>
  );
}
