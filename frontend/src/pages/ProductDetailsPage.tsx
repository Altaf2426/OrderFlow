import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { productsApi } from '../api/products';
import { useAuth } from '../auth/AuthContext';
import { useConfig } from '../config/ConfigContext';
import { AvailabilityBadge } from '../components/ui/Badge';
import { Button, buttonClass } from '../components/ui/Button';
import { ErrorState, PageLoader } from '../components/ui/States';
import { ProductTile } from '../components/ui/ProductTile';
import { useToast } from '../components/ui/Toast';
import { useCartActions } from '../hooks/useCart';
import { formatMoney } from '../utils/format';

export function ProductDetailsPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { status } = useAuth();
  const toast = useToast();
  const config = useConfig();
  const { add } = useCartActions();
  const [quantity, setQuantity] = useState(1);
  const product = useQuery({ queryKey: ['product', id], queryFn: () => productsApi.get(id), enabled: Number.isFinite(id) });

  if (product.isPending) return <PageLoader label="Loading product…" />;
  if (product.isError) return <ErrorState error={product.error} onRetry={() => void product.refetch()} />;
  const p = product.data;
  const purchasable = p.active && p.availableQuantity > 0;
  const max = Math.min(config.maxLineQuantity, Math.max(1, p.availableQuantity));

  const onAdd = () => {
    if (status !== 'authenticated') { navigate('/login', { state: { from: `/products/${p.id}` } }); return; }
    add.mutate({ productId: p.id, quantity }, { onSuccess: () => toast.success(`Added ${quantity} × ${p.name} to your cart`) });
  };

  return (
    <div>
      <Link to="/" className="text-sm text-brand underline">← Back to shop</Link>
      <div className="mt-4 grid gap-8 md:grid-cols-[320px_1fr]">
        <ProductTile name={p.name} category={p.category} className="h-64 rounded-lg text-5xl" />
        <div>
          <div className="text-sm text-ink-faint">{p.category} · SKU {p.sku}</div>
          <h1 className="mt-1">{p.name}</h1>
          <div className="mt-3 flex items-center gap-3">
            <span className="text-2xl font-semibold">{formatMoney(p.price)}</span>
            <AvailabilityBadge availability={p.availability} quantity={p.availableQuantity} />
          </div>
          {p.description && <p className="mt-4 max-w-prose text-ink-soft">{p.description}</p>}

          {!p.active && <p role="status" className="mt-6 rounded-md bg-paper-sunk px-3 py-2 text-ink-soft">This product is no longer sold. Browse the shop for alternatives.</p>}
          {p.active && p.availableQuantity === 0 && <p role="status" className="mt-6 rounded-md bg-danger-tint px-3 py-2 text-danger">Currently out of stock.</p>}

          {purchasable && (
            <div className="mt-6 flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="qty" className="mb-1 block text-sm font-medium">Quantity</label>
                <input id="qty" type="number" min={1} max={max} value={quantity}
                  onChange={(e) => setQuantity(Math.min(max, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-24 rounded-md border border-line-strong bg-paper-raised px-3 py-2" />
              </div>
              <Button onClick={onAdd} loading={add.isPending}>Add to cart</Button>
              <Link to="/cart" className={buttonClass('secondary')}>View cart</Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
