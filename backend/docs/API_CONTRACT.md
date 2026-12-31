# OrderFlow API contract (v1)

Base URL: `http://localhost:8080`. JSON everywhere. The machine-readable OpenAPI 3 document is generated from the
controllers by springdoc at **`/v3/api-docs`**; the interactive UI is at **`/swagger-ui.html`**.
Export a copy with `curl http://localhost:8080/v3/api-docs -o docs/openapi.json` while the app is running.

This file is the human-readable contract the React frontend was written against.

## Conventions

| Topic | Rule |
|---|---|
| Auth | `Authorization: Bearer <accessToken>`. Access token only; **no refresh endpoint**. Lifetime 60 min (`orderflow.jwt.expiration-minutes`). |
| Roles | `CUSTOMER`, `ADMIN`. `/api/admin/**` requires `ADMIN` (enforced in `SecurityConfig`). |
| Money | JSON numbers with 2 decimals, single currency (USD). Always computed server-side. |
| Timestamps | ISO-8601 UTC strings (`Instant`). |
| Pagination | `page` (0-based, default 0), `size` (default per endpoint, clamped to 1..100). Response envelope below. |
| IDs | numeric (`Long`). Orders also have a human `reference` such as `OF-20261031-K7M2QX`. |

### Page envelope
```json
{ "content": [ ... ], "page": 0, "size": 12, "totalElements": 31, "totalPages": 3, "first": true, "last": false }
```

### Error body (every non-2xx response)
```json
{
  "timestamp": "2026-10-31T10:15:30.123Z",
  "status": 409,
  "code": "INSUFFICIENT_STOCK",
  "message": "Some items are no longer available in the requested quantity. ...",
  "path": "/api/checkout",
  "fieldErrors": [ { "field": "email", "message": "must be a well-formed email address" } ],   // only for VALIDATION_FAILED
  "details": { "items": [ { "productId": 4, "name": "...", "requested": 3, "available": 1, "reason": "INSUFFICIENT_STOCK" } ] }   // optional
}
```
Clients must branch on `code`, never on `message`. Stack traces and SQL never appear.

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Bean validation failed (`fieldErrors`) |
| 400 | `MALFORMED_REQUEST`, `MISSING_HEADER`, `MISSING_PARAMETER`, `INVALID_PARAMETER`, `INVALID_IDEMPOTENCY_KEY`, `INVALID_ADJUSTMENT` | Bad request shape |
| 401 | `UNAUTHORIZED` | Missing / invalid / expired token |
| 401 | `INVALID_CREDENTIALS` | Login failed |
| 403 | `FORBIDDEN` | Authenticated but wrong role |
| 404 | `NOT_FOUND` | Unknown id, or somebody else's order |
| 409 | `EMAIL_TAKEN`, `DUPLICATE_SKU` | Uniqueness |
| 409 | `INSUFFICIENT_STOCK` | Cart/checkout quantity exceeds availability (`details`) |
| 409 | `PRODUCT_UNAVAILABLE` | Product inactive (cart add or checkout) |
| 409 | `QUANTITY_LIMIT` | More than 99 units in one line |
| 409 | `INVALID_ORDER_STATE` | Action not allowed in the order's current status (`details.currentStatus`) |
| 409 | `STALE_ORDER_STATE` | Admin sent `expectedCurrentStatus` that no longer matches |
| 409 | `STALE_PRODUCT`, `CONCURRENT_MODIFICATION`, `DATA_CONFLICT` | Optimistic-lock / integrity conflicts |
| 409 | `STOCK_BELOW_RESERVED` | Admin tried to drop on-hand below reserved units |
| 409 | `IDEMPOTENCY_IN_PROGRESS` | Same key still being processed (rare) |
| 422 | `CART_EMPTY`, `IDEMPOTENCY_KEY_REUSED` | Semantically invalid checkout |
| 500 | `INTERNAL_ERROR` | Generic; details only in server logs |

## Enums
* `Role`: `CUSTOMER | ADMIN`
* `OrderStatus`: `PENDING_PAYMENT | PAYMENT_FAILED | PAID | SHIPPED | DELIVERED | CANCELLED`
* `PaymentStatus`: `SUCCEEDED | FAILED | REFUNDED`
* `PaymentScenario` (simulation control): `APPROVE | DECLINE | RANDOM`
* `Availability`: `IN_STOCK | LOW_STOCK | OUT_OF_STOCK | UNAVAILABLE`
* `CartIssue`: `PRODUCT_UNAVAILABLE | OUT_OF_STOCK | INSUFFICIENT_STOCK`
* `MovementType`: `ADJUSTMENT | RESERVED | RELEASED | CONSUMED | RESTOCKED`

## Configuration (public, GET only)
`GET /api/config` is called by the UI before anything else. The frontend hard-codes none of these values.

```json
{ "currency": "USD", "locale": "en-US", "paymentSimulated": true,
  "defaultPageSize": 12, "ordersPageSize": 10, "adminPageSize": 15,
  "maxLineQuantity": 99, "lowStockThreshold": 5, "reservationTtlMinutes": 30,
  "orderStatuses": ["PENDING_PAYMENT", "PAYMENT_FAILED", "PAID", "SHIPPED", "DELIVERED", "CANCELLED"],
  "paymentScenarios":  [ { "value": "APPROVE", "label": "Approve", "description": "..." } ],
  "catalogueSorts":    [ { "value": "name_asc", "label": "Name A–Z", "description": null } ],
  "adminProductSorts": [ { "value": "stock_asc", "label": "Lowest stock first", "description": null } ] }
```
Sources: `orderflow.shop.*` and `orderflow.stock.*` / `orderflow.reservation.*` properties, the `OrderStatus`, `PaymentScenario` and `ProductSort` enums.
Unknown or admin-only `sort` values on the public catalogue silently fall back to `name_asc`.

## Auth
| Method & path | Body | Success |
|---|---|---|
| `POST /api/auth/register` (public) | `{email, password, fullName}` — password 8-72 chars with a letter and a digit | `201 AuthResponse` |
| `POST /api/auth/login` (public) | `{email, password}` | `200 AuthResponse` |
| `GET /api/auth/me` | – | `200 UserResponse` |

```json
AuthResponse = { "accessToken": "...", "tokenType": "Bearer", "expiresInSeconds": 3600,
                 "user": { "id": 1, "email": "a@b.io", "fullName": "A B", "role": "CUSTOMER" } }
```

## Catalogue (public, GET only)
| Path | Notes |
|---|---|
| `GET /api/products?q&category&inStock&sort&page&size` | active products only. `sort`: `name_asc` (default) `name_desc` `price_asc` `price_desc` `newest`. default `size` = `orderflow.shop.default-page-size` |
| `GET /api/products/categories` | `string[]` |
| `GET /api/products/{id}` | also returns inactive products (`active:false`, `availability:"UNAVAILABLE"`) |

```json
ProductResponse = { "id": 1, "sku": "EL-HP-001", "name": "...", "description": "...", "category": "Electronics",
                    "price": 129.99, "active": true, "availableQuantity": 40, "availability": "IN_STOCK", "createdAt": "..." }
```
`LOW_STOCK` means available ≤ `orderflow.stock.low-stock-threshold` (5).

## Cart (authenticated) — server-side; every call returns the whole cart
| Method & path | Body |
|---|---|
| `GET /api/cart` | – |
| `POST /api/cart/items` | `{productId, quantity 1..99}` (adds to existing quantity) |
| `PUT /api/cart/items/{productId}` | `{quantity 1..99}` |
| `DELETE /api/cart/items/{productId}` | – (idempotent) |
| `DELETE /api/cart` | – |

```json
CartResponse = { "items": [ { "productId": 1, "sku": "...", "name": "...", "unitPrice": 10.00, "quantity": 2, "lineTotal": 20.00,
                              "availableQuantity": 40, "active": true, "issue": null } ],
                 "totalQuantity": 2, "estimatedTotal": 20.00, "hasIssues": false }
```
`estimatedTotal` is informational. The authoritative total is the order's `totalAmount`.

## Checkout & orders (authenticated)
`POST /api/checkout` — header **`Idempotency-Key`** (8-100 chars `[A-Za-z0-9_-]`) is mandatory. Body `{shippingName, shippingAddress}`.
* `201` new order, header `Idempotent-Replay: false`
* `200` key already used with the same body → original order returned, header `Idempotent-Replay: true`
* `409 INSUFFICIENT_STOCK | PRODUCT_UNAVAILABLE` (+ `details.items[]`), `422 CART_EMPTY | IDEMPOTENCY_KEY_REUSED`
* A failed attempt leaves no trace (full rollback), so the same key may be retried after fixing the cause.

| Method & path | Notes |
|---|---|
| `GET /api/orders?status&page&size` | my orders, newest first (`size` default 10) → `Page<OrderSummaryResponse>` |
| `GET /api/orders/{id}` | `OrderDetailResponse`; 404 for other users' orders |
| `POST /api/orders/{id}/pay` | body `{scenario}`; **simulated**. `200` always carries the result: `payment.status` `SUCCEEDED` (order `PAID`) or `FAILED` (order `PAYMENT_FAILED`, retry allowed). `409 INVALID_ORDER_STATE` if not payable |
| `POST /api/orders/{id}/cancel` | allowed iff `canCancel`; releases reservation or restocks + refunds (simulated) |

```json
OrderSummaryResponse = { "id": 1, "reference": "OF-20261031-K7M2QX", "status": "PENDING_PAYMENT", "totalAmount": 60.00, "itemCount": 3,
                         "customerEmail": "...", "customerName": "...", "createdAt": "...", "canPay": true, "canCancel": true }
OrderDetailResponse  = { ...summary fields..., "updatedAt": "...", "reservationExpiresAt": "..."|null,
                         "shippingName": "...", "shippingAddress": "...",
                         "items": [ { "productId": 1, "sku": "...", "name": "...", "unitPrice": 20.00, "quantity": 3, "lineTotal": 60.00 } ],
                         "payment": null | { "status": "FAILED", "attempts": 2, "failureReason": "Simulated decline: ...", "providerReference": "SIM-AB12CD34", "simulated": true },
                         "history": [ { "fromStatus": null, "toStatus": "PENDING_PAYMENT", "actor": "CUSTOMER", "note": "...", "changedAt": "..." } ] }
```
`canPay` / `canCancel` are computed by the backend from the status; clients must use them instead of re-deriving rules.
Unpaid reservations expire after `orderflow.reservation.ttl-minutes` (30) and the order becomes `CANCELLED` (actor `SYSTEM`).

### Order status machine
```
PENDING_PAYMENT --pay ok--> PAID --admin--> SHIPPED --admin--> DELIVERED
      |   ^                    \
 pay failed retry               \--> (cancel allowed from PENDING_PAYMENT, PAYMENT_FAILED, PAID)
      v   |                              all cancels -> CANCELLED
 PAYMENT_FAILED
```

## Admin (role ADMIN)
| Method & path | Notes |
|---|---|
| `GET /api/admin/stats` | `{totalOrders, ordersByStatus{status:n}, revenue, activeProducts, lowStockProducts, lowStockThreshold}`; revenue = PAID+SHIPPED+DELIVERED |
| `GET /api/admin/products?q&category&status&lowStock&sort&page&size` | `status` `ALL|ACTIVE|INACTIVE`; `sort` adds `stock_asc`; `size` default 20 |
| `GET /api/admin/products/{id}` | `AdminProductResponse` |
| `POST /api/admin/products` | `{sku,name,description?,category,price>=0.01,initialStock?}` → `201` |
| `PUT /api/admin/products/{id}` | same body + `version` (from last read) → `409 STALE_PRODUCT` if outdated |
| `POST /api/admin/products/{id}/deactivate` , `/activate` | soft delete toggle |
| `POST /api/admin/products/{id}/stock-adjustments` | `{delta (non-zero int), reason}`; `409 STOCK_BELOW_RESERVED` |
| `GET /api/admin/products/{id}/inventory-movements?page&size` | audit trail, newest first |
| `GET /api/admin/orders?status&q&page&size` | `q` matches reference or customer email |
| `GET /api/admin/orders/{id}` | `OrderDetailResponse` |
| `PATCH /api/admin/orders/{id}/status` | `{status, note?, expectedCurrentStatus?}`; allowed: PAID→SHIPPED, SHIPPED→DELIVERED, PENDING_PAYMENT/PAYMENT_FAILED/PAID→CANCELLED |

```json
AdminProductResponse = { ...ProductResponse fields..., "onHandQuantity": 40, "reservedQuantity": 2, "availableQuantity": 38, "version": 3 }
```

## Demo accounts (created by `DataSeeder` when `orderflow.seed.enabled=true`)
`admin@orderflow.local / Admin123!` (ADMIN) · `customer@orderflow.local / Customer123!` (CUSTOMER)
