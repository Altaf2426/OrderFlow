import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cartApi } from '../api/cart';
import { errorMessage, normalizeError } from '../api/errors';
import type { Cart } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../components/ui/Toast';

export const CART_KEY = ['cart'] as const;

export function useCart() {
  const { status } = useAuth();
  return useQuery({ queryKey: CART_KEY, queryFn: cartApi.get, enabled: status === 'authenticated' });
}

/** Every cart endpoint returns the full cart, so the cache is replaced with the server's answer (never patched locally). */
export function useCartActions() {
  const qc = useQueryClient();
  const toast = useToast();
  const onSuccess = (cart: Cart) => qc.setQueryData(CART_KEY, cart);
  const onError = (e: unknown) => {
    toast.error(errorMessage(e));
    if (normalizeError(e).code === 'INSUFFICIENT_STOCK' || normalizeError(e).code === 'PRODUCT_UNAVAILABLE') {
      void qc.invalidateQueries({ queryKey: CART_KEY });
    }
  };
  const add = useMutation({ mutationFn: (v: { productId: number; quantity: number }) => cartApi.add(v.productId, v.quantity), onSuccess, onError });
  const setQuantity = useMutation({ mutationFn: (v: { productId: number; quantity: number }) => cartApi.setQuantity(v.productId, v.quantity), onSuccess, onError });
  const remove = useMutation({ mutationFn: (productId: number) => cartApi.remove(productId), onSuccess, onError });
  const clear = useMutation({ mutationFn: () => cartApi.clear(), onSuccess, onError });
  return { add, setQuantity, remove, clear };
}
