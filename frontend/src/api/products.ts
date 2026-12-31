import { apiClient } from './client';
import type { CatalogueParams, Page, Product } from './types';

export const productsApi = {
  list: (params: CatalogueParams) =>
    apiClient.get<Page<Product>>('/api/products', { params: cleanParams(params) }).then((r) => r.data),
  get: (id: number) => apiClient.get<Product>(`/api/products/${id}`).then((r) => r.data),
  categories: () => apiClient.get<string[]>('/api/products/categories').then((r) => r.data),
};

/** Drops empty values so the URL only carries real filters. */
export function cleanParams<T extends object>(params: T): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    out[k] = v as string | number | boolean;
  }
  return out;
}
