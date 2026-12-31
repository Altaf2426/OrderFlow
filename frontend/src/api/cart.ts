import { apiClient } from './client';
import type { Cart } from './types';

export const cartApi = {
  get: () => apiClient.get<Cart>('/api/cart').then((r) => r.data),
  add: (productId: number, quantity: number) => apiClient.post<Cart>('/api/cart/items', { productId, quantity }).then((r) => r.data),
  setQuantity: (productId: number, quantity: number) =>
    apiClient.put<Cart>(`/api/cart/items/${productId}`, { quantity }).then((r) => r.data),
  remove: (productId: number) => apiClient.delete<Cart>(`/api/cart/items/${productId}`).then((r) => r.data),
  clear: () => apiClient.delete<Cart>('/api/cart').then((r) => r.data),
};
