// Types mirror backend/docs/API_CONTRACT.md (DTO records in the Spring Boot code). Do not add fields that the API does not return.

export type Role = 'CUSTOMER' | 'ADMIN';
export type OrderStatus = 'PENDING_PAYMENT' | 'PAYMENT_FAILED' | 'PAID' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
export type PaymentStatus = 'SUCCEEDED' | 'FAILED' | 'REFUNDED';
export type PaymentScenario = 'APPROVE' | 'DECLINE' | 'RANDOM';
export type Availability = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'UNAVAILABLE';
export type CartIssue = 'PRODUCT_UNAVAILABLE' | 'OUT_OF_STOCK' | 'INSUFFICIENT_STOCK';
export type MovementType = 'ADJUSTMENT' | 'RESERVED' | 'RELEASED' | 'CONSUMED' | 'RESTOCKED';

export interface Page<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

export interface User { id: number; email: string; fullName: string; role: Role }
export interface AuthResponse { accessToken: string; tokenType: string; expiresInSeconds: number; user: User }
export interface RegisterRequest { email: string; password: string; fullName: string }
export interface LoginRequest { email: string; password: string }

export interface Product {
  id: number; sku: string; name: string; description: string | null; category: string; price: number;
  active: boolean; availableQuantity: number; availability: Availability; createdAt: string;
}
export interface AdminProduct extends Product {
  onHandQuantity: number; reservedQuantity: number; version: number;
}
export interface CatalogueParams { q?: string; category?: string; inStock?: boolean; sort?: string; page?: number; size?: number }

export interface CartItem {
  productId: number; sku: string; name: string; unitPrice: number; quantity: number; lineTotal: number;
  availableQuantity: number; active: boolean; issue: CartIssue | null;
}
export interface Cart { items: CartItem[]; totalQuantity: number; estimatedTotal: number; hasIssues: boolean }

export interface CheckoutRequest { shippingName: string; shippingAddress: string }
export interface OrderItem { productId: number; sku: string; name: string; unitPrice: number; quantity: number; lineTotal: number }
export interface PaymentSummary { status: PaymentStatus; attempts: number; failureReason: string | null; providerReference: string | null; simulated: boolean }
export interface StatusHistoryEntry { fromStatus: OrderStatus | null; toStatus: OrderStatus; actor: string; note: string | null; changedAt: string }
export interface OrderSummary {
  id: number; reference: string; status: OrderStatus; totalAmount: number; itemCount: number;
  customerEmail: string; customerName: string; createdAt: string; canPay: boolean; canCancel: boolean;
}
// The detail response carries everything in the summary except itemCount (it lists the items themselves).
export interface OrderDetail extends Omit<OrderSummary, 'itemCount'> {
  updatedAt: string; reservationExpiresAt: string | null; shippingName: string; shippingAddress: string;
  items: OrderItem[]; payment: PaymentSummary | null; history: StatusHistoryEntry[];
}
export interface CheckoutResult { order: OrderDetail; replayed: boolean }

export interface ProductUpsert {
  sku: string; name: string; description?: string; category: string; price: number; initialStock?: number; version?: number;
}
export interface StockMovement { id: number; type: MovementType; quantity: number; reason: string | null; orderId: number | null; actorUserId: number | null; createdAt: string }
export interface AdminStats {
  totalOrders: number; ordersByStatus: Record<OrderStatus, number>; revenue: number;
  activeProducts: number; lowStockProducts: number; lowStockThreshold: number;
}

export interface ConfigOption { value: string; label: string; description: string | null }
/** GET /api/config: display and business configuration owned by the backend. */
export interface AppConfig {
  currency: string; locale: string; paymentSimulated: boolean;
  defaultPageSize: number; ordersPageSize: number; adminPageSize: number;
  maxLineQuantity: number; lowStockThreshold: number; reservationTtlMinutes: number;
  orderStatuses: string[]; paymentScenarios: ConfigOption[]; catalogueSorts: ConfigOption[]; adminProductSorts: ConfigOption[];
}
