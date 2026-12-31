import { apiClient } from './client';
import { cleanParams } from './products';
import type {
  AdminProduct, AdminStats, OrderDetail, OrderStatus, OrderSummary, Page, ProductUpsert, StockMovement,
} from './types';

export interface AdminProductParams { q?: string; category?: string; status?: 'ALL' | 'ACTIVE' | 'INACTIVE'; lowStock?: boolean; sort?: string; page?: number; size?: number }
export interface AdminOrderParams { status?: OrderStatus; q?: string; page?: number; size?: number }

export const adminApi = {
  stats: () => apiClient.get<AdminStats>('/api/admin/stats').then((r) => r.data),

  products: (params: AdminProductParams) =>
    apiClient.get<Page<AdminProduct>>('/api/admin/products', { params: cleanParams(params) }).then((r) => r.data),
  product: (id: number) => apiClient.get<AdminProduct>(`/api/admin/products/${id}`).then((r) => r.data),
  createProduct: (body: ProductUpsert) => apiClient.post<AdminProduct>('/api/admin/products', body).then((r) => r.data),
  updateProduct: (id: number, body: ProductUpsert) => apiClient.put<AdminProduct>(`/api/admin/products/${id}`, body).then((r) => r.data),
  setProductActive: (id: number, active: boolean) =>
    apiClient.post<AdminProduct>(`/api/admin/products/${id}/${active ? 'activate' : 'deactivate'}`).then((r) => r.data),
  adjustStock: (id: number, delta: number, reason: string) =>
    apiClient.post<AdminProduct>(`/api/admin/products/${id}/stock-adjustments`, { delta, reason }).then((r) => r.data),
  movements: (id: number, page = 0) =>
    apiClient.get<Page<StockMovement>>(`/api/admin/products/${id}/inventory-movements`, { params: { page, size: 10 } }).then((r) => r.data),

  orders: (params: AdminOrderParams) =>
    apiClient.get<Page<OrderSummary>>('/api/admin/orders', { params: cleanParams(params) }).then((r) => r.data),
  order: (id: number) => apiClient.get<OrderDetail>(`/api/admin/orders/${id}`).then((r) => r.data),
  changeOrderStatus: (id: number, status: OrderStatus, expectedCurrentStatus: OrderStatus, note?: string) =>
    apiClient.patch<OrderDetail>(`/api/admin/orders/${id}/status`, { status, expectedCurrentStatus, note: note || undefined }).then((r) => r.data),
};
