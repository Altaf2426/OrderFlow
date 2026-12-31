# OrderFlow backend: learning guide

Every concept below is explained with the code that is actually in this repository. File names are relative to
`src/main/java/com/orderflow/`. Read it top to bottom once, then use it as interview preparation (the last section
lists likely questions and where the answers live).

---------------------------------------------------------------------------------------------------

## 1. The shape of a request

```
HTTP ─► SecurityFilterChain ─► JwtAuthFilter ─► DispatcherServlet ─► Controller ─► Service (@Transactional) ─► Repository ─► PostgreSQL
              │ 401/403 JSON (SecurityErrorHandlers)                      │ ApiException / validation ─► GlobalExceptionHandler ─► ApiError JSON
```

* **Controllers** (`*Controller`) only translate HTTP ⇄ method calls: bind JSON, run `@Valid`, read the authenticated
  principal, set status codes. No business rules.
* **Services** own business rules and **transaction boundaries**. DTOs are built *inside* the transaction because
  `spring.jpa.open-in-view=false` (see 5.1).
* **Repositories** are Spring Data interfaces. Where correctness matters they contain hand-written JPQL (atomic updates).
* **DTOs are Java records** (`OrderDtos`, `ProductDtos`, …). Entities never leave the service layer, so a JSON shape can
  change without touching the schema and lazy-loading surprises cannot happen during serialisation.

## 2. Security

### 2.1 Stateless JWT
`security/JwtService.java` signs an HS256 token containing `sub` (user id), `email`, `role`, `iat`, `exp`:

```java
Jwts.builder().subject(String.valueOf(user.getId())).claim("email", ...).claim("role", user.getRole().name())
    .issuedAt(Date.from(now)).expiration(Date.from(now.plus(ttl))).signWith(key).compact();
```
The constructor refuses a secret shorter than 32 bytes (`IllegalStateException`) so a weak key fails at startup, not in production.

`JwtAuthFilter` runs once per request, parses `Authorization: Bearer …`, and builds an `AuthUser(id, email, role)` principal
**from the claims alone** – no database call. Trade-off: a role change or deleted account takes effect only when the token
expires (60 min). For this project that is acceptable; the alternative is loading the user each request.
An invalid/expired token does not throw: the filter leaves the request anonymous and the entry point answers 401.
The filter is deliberately **not a `@Component`**; otherwise Spring Boot would also register it as a plain servlet filter and it
would run twice.

**No refresh token.** A refresh flow needs a second long-lived secret, rotation and revocation, and is the classic source of
infinite-retry bugs. With a 60-minute access token, the frontend simply logs the user out on 401.

### 2.2 Authorisation
`config/SecurityConfig.java` declares the rules in one place:
```java
.requestMatchers(HttpMethod.GET, "/api/products", "/api/products/**").permitAll()
.requestMatchers("/api/admin/**").hasRole("ADMIN")
.anyRequest().authenticated()
```
`hasRole("ADMIN")` matches the authority `ROLE_ADMIN` that `JwtAuthFilter` attaches. URL rules are the **security boundary**; the
frontend hiding admin menus is only UX. `AuthIntegrationTest.protectedEndpointsRequire…` proves a customer gets 403 on `/api/admin/stats`.

* **401 vs 403.** 401 = "I don't know who you are" (no/invalid token) → `AuthenticationEntryPoint`. 403 = "I know you, but no" →
  `AccessDeniedHandler`. Both are implemented by `SecurityErrorHandlers`, because they fire in the filter chain *before* any
  controller exists, so `@RestControllerAdvice` cannot handle them. They write the same `ApiError` JSON.
* **Why CSRF is disabled.** CSRF abuses *automatically attached credentials* (cookies). This API authenticates with a header the
  browser never adds by itself, and creates no session (`SessionCreationPolicy.STATELESS`). If you ever move the token into a cookie,
  re-enable CSRF protection.
* **CORS.** `corsConfigurationSource` allows only origins from `orderflow.cors.allowed-origins`, lists the allowed headers
  (including `Idempotency-Key`) and **exposes** `Idempotent-Replay` – browsers hide non-standard response headers from JavaScript
  unless they are exposed.
* **Passwords** are hashed with BCrypt (`AuthService.register`). Login returns the identical error for "unknown email" and
  "wrong password" so accounts cannot be enumerated. Public registration can only create `CUSTOMER`; admins exist only via the seeder / SQL.
* **Order ownership.** Another user's order answers **404**, not 403 (`OrderService.lockOwned`) so ids cannot be probed.

## 3. The database schema is the source of truth

`db/migration/V1__init.sql` is applied by **Flyway**; Hibernate runs with `ddl-auto: none`. Schema changes are new numbered
migration files, never edits to V1 once it has been applied anywhere.

Constraints are the last line of defence, independent of application bugs:
```sql
create table inventory (
  product_id bigint primary key references products (id) on delete cascade,
  on_hand  integer not null check (on_hand >= 0),
  reserved integer not null default 0 check (reserved >= 0),
  constraint ck_inventory_reserved_le_on_hand check (reserved <= on_hand));
```
Even a faulty query cannot oversell: `update inventory set reserved = 99` fails with `ck_inventory_reserved_le_on_hand`
(this was executed against real PostgreSQL while building the project). Other examples: `unique (user_id, product_id)` on cart lines,
`unique (user_id, idem_key)` on the idempotency ledger, `unique (order_id, attempt_no)` on payments, enum `CHECK`s on status columns.

`order_items` stores **snapshots** (`sku`, `product_name`, `unit_price`). `CheckoutIntegrationTest` changes the product price after
checkout and asserts the order still shows the old price.

## 4. Money
`BigDecimal` mapped to `numeric(12,2)` – never `double`. Totals are computed on the server: `OrderItem` computes
`lineTotal = unitPrice × quantity`, `CustomerOrder.addItem` accumulates `totalAmount`. The cart's `estimatedTotal` is explicitly
informational.

## 5. JPA / Hibernate in depth

### 5.1 `open-in-view: false`
With the default (`true`) the persistence session stays open during JSON serialisation, so lazy collections load on demand – hiding
N+1 queries and tying the controller to the DB. We switch it off and map to DTOs inside `@Transactional` services
(`OrderMapper.toDetail`). Accessing a lazy field outside a transaction would throw `LazyInitializationException` – by design.

### 5.2 Entities vs. read models
Writes use entities (`Product`, `CustomerOrder`). Listing products needs product **and** stock, so a read model is used instead of
an entity graph: `ProductRow`, filled by a JPQL *constructor expression*, one query, no N+1:
```java
String ROW = "select new com.orderflow.product.ProductRow(p.id, p.sku, ..., i.onHand, i.reserved, p.version) "
           + "from Product p join Inventory i on i.productId = p.id ";
```
`join Inventory i on i.productId = p.id` is an *entity join* on a non-mapped relation (Hibernate 6). `Inventory` deliberately has no
`@OneToOne` to `Product`; stock is updated by atomic SQL (section 7), and a mapped association would invite loading and modifying it.

Optional filters use sentinel values instead of `:param is null`:
```java
"and (:category = '' or p.category = :category) and (:inStockOnly = false or (i.onHand - i.reserved) > 0) ..."
```
because null-typed parameters are notoriously fragile on PostgreSQL. Sorting is a whitelist (`ProductService.SORTS`) mapped to
`case when :sort = 'price_asc' then p.price end asc, …` – user input never becomes SQL text. Paging runs as two queries
(`findRows` + `countRows`) assembled into a `PageImpl`, so the `sort` parameter never has to exist in the count query.

Admin order search is dynamic, so it uses a **`Specification`** (`OrderService.adminList`) – predicates are added only when the filter is present.
`Texts.likeTerm` lower-cases and escapes `% _ \` so user input is matched literally.

### 5.3 N+1 and `@BatchSize`
`CustomerOrder.items` is lazy. Listing 10 orders and reading each `items.size()` would be 1 + 10 queries. `@BatchSize(size = 50)` on the
collection makes Hibernate load the items of up to 50 orders in **one** `where order_id in (…)` query.

### 5.4 Bulk updates bypass the persistence context
`@Modifying @Query("update Inventory …")` runs SQL directly; entities already loaded in the session are **not** refreshed. Rules we follow:
(1) inventory entities are never loaded and modified in the same transaction; (2) cart reads before a bulk write use *scalar* queries
(`CartItemRepository.findQuantity`) so no stale `CartItem` is cached; (3) we do not use `clearAutomatically`, because it would detach the
`CustomerOrder` and `IdempotencyKey` entities that checkout still needs to modify.

### 5.5 Locking – optimistic and pessimistic, and why both
* **Optimistic** (`@Version` on `Product`, `CustomerOrder`): `UPDATE … SET version = version+1 WHERE id=? AND version=?`; zero rows ⇒
  `ObjectOptimisticLockingFailureException` ⇒ HTTP 409 `CONCURRENT_MODIFICATION`. Good when conflicts are rare and you do not want to
  hold DB locks while a human edits a form. `ProductService.update` also compares the `version` the admin UI sent and returns
  `STALE_PRODUCT` (tested in `AdminProductIntegrationTest`).
* **Pessimistic** (`OrderRepository.findByIdForUpdate`, `@Lock(PESSIMISTIC_WRITE)` ⇒ `SELECT … FOR UPDATE`): used for order state
  transitions, where a conflict is likely (double-click on Pay) and the critical section is short. The second caller *waits*, then sees
  the new state and gets a clean 409.

### 5.6 Naming trap
The entity is `CustomerOrder` (table `orders`) because `Order` collides with the `ORDER BY` keyword in JPQL/SQL.

## 6. Transactions

* `@Transactional` on a service method = one DB transaction; a `RuntimeException` (including `ApiException`) rolls everything back.
  `CheckoutService.checkout` relies on this: throwing `INSUFFICIENT_STOCK` after reserving line 1 undoes that reservation, the
  order row, *and* the idempotency claim. `CheckoutIntegrationTest.insufficientStock…` asserts all three are gone.
* `@Transactional(propagation = MANDATORY)` on `InventoryService`: stock may only change inside an existing business transaction.
  Calling it standalone fails immediately, which prevents "stock moved but the order was never saved".
* `readOnly = true` on queries lets Spring/Hibernate skip dirty checking and flush.
* **Self-invocation pitfall.** Spring applies `@Transactional` through a proxy; calling a `@Transactional` method from another method
  of the *same class* bypasses the proxy. That is why `ReservationExpiryJob` is a separate bean calling `orderService.expireIfDue(id)`:
  each order is expired in its **own** transaction, so one failing order cannot roll back or block the others.
* Calls that must be a single atomic unit go through one service method; e.g. `CheckoutService` calls `orderService.detail(order)` (no
  transaction needed, joins the current one).

## 7. Inventory reservation (the heart of the system)

Three numbers per product: `onHand` (physical), `reserved` (promised to unpaid orders) and **`available = onHand − reserved`**.

```
checkout  : reserved += n            (stock is held; nothing leaves the shelf yet)
pay ok    : onHand -= n, reserved -= n   (reservation becomes a real deduction)
cancel before payment / expiry : reserved -= n
cancel after payment           : onHand += n   (restock)
admin adjust : onHand += delta, never below reserved
```

### 7.1 The race that naive code loses
```java
// WRONG: read-then-write
int available = repo.findAvailable(id);
if (available >= qty) repo.setReserved(id, reserved + qty);   // two threads both pass the check
```
### 7.2 The fix: one atomic statement
`inventory/InventoryRepository.java`:
```java
@Modifying(flushAutomatically = true)
@Query("update Inventory i set i.reserved = i.reserved + :qty "
     + "where i.productId = :pid and (i.onHand - i.reserved) >= :qty")
int reserve(@Param("pid") Long productId, @Param("qty") int qty);
```
The business rule is *inside* the WHERE clause. PostgreSQL locks the row for the duration of the statement, so concurrent callers
queue up and each re-evaluates the condition against the latest committed value. The return value (rows changed) is the answer:
`0` means "not enough stock". There is no window between check and write.

This was reproduced directly against PostgreSQL 16 while developing: 8 concurrent `reserve(1)` calls on a product with 3 units
returned `UPDATE 1` three times and `UPDATE 0` five times, final `reserved = 3`.
`CheckoutConcurrencyTest.eightBuyersRace…` asserts the same through the HTTP API.

### 7.3 Deadlock avoidance
Transaction A reserving products (1, 2) while B reserves (2, 1) can deadlock. `CartItemRepository.findByUserIdOrderByProductIdAsc`
and `OrderService.sortedItems` make every transaction touch inventory rows in **ascending product-id order**.

### 7.4 Audit trail
`InventoryService` writes an `inventory_movements` row (`RESERVED | RELEASED | CONSUMED | RESTOCKED | ADJUSTMENT`) for every change,
in the same transaction, so the ledger can never disagree with the stock numbers. Admins see it via
`GET /api/admin/products/{id}/inventory-movements`.

## 8. Checkout and idempotency

**Problem:** networks retry and users double-click. `POST /api/checkout` must not create two orders or reserve stock twice.

**Mechanism:** the client sends an `Idempotency-Key` header (generated per *logical attempt*; the React app keeps it across retries and
creates a new one only for a genuinely new attempt). `CheckoutService.checkout`:

1. `idempotency.insertIfAbsent(userId, key, hash)` – native SQL `INSERT … ON CONFLICT (user_id, idem_key) DO NOTHING`.
2. **Inserted (1 row)** → this is the first time: validate cart → create order → reserve stock → clear cart → store `orderId` on the claim.
3. **Not inserted (0 rows)** → seen before: compare `request_hash`; if different ⇒ `422 IDEMPOTENCY_KEY_REUSED`; if same ⇒ return the *original*
   order with HTTP 200 and `Idempotent-Replay: true`.

**Why simultaneous duplicates are safe.** If request B arrives while A's transaction is still open, B's `INSERT … ON CONFLICT DO NOTHING`
**blocks** on the unique index until A commits or rolls back. If A commits, B's insert does nothing and B returns A's order; if A rolls back
(e.g. no stock), B proceeds as a fresh attempt. This "wait on the unique index" behaviour was verified with two parallel `psql` sessions, and
`CheckoutConcurrencyTest.sixSimultaneousRequests…` asserts 1×201 + 5×200 and exactly one order row.

**Fingerprint scope.** The cart is server-side state, not part of the request body, and it is empty on a replay, so the hash covers only the
client-supplied data (shipping name/address).

**Failure semantics.** Because the claim is inserted inside the same transaction, a failed attempt leaves nothing behind – the same key can be
retried after the user fixes their cart. A *successful* attempt is remembered forever (a real system would add a TTL cleanup job).

## 9. The order state machine

`order/OrderStatus.java` is the only place transitions are defined:
```
PENDING_PAYMENT ─pay ok→ PAID ─admin→ SHIPPED ─admin→ DELIVERED
PENDING_PAYMENT ─pay fail→ PAYMENT_FAILED ─retry→ …          cancel allowed from PENDING_PAYMENT / PAYMENT_FAILED / PAID
```
`isPayable()`, `isCancellable()` and `canAdminTransitionTo()` use `switch` expressions that must cover every enum constant (the compiler
enforces it when a status is added). The API exposes the results as `canPay` / `canCancel` so the UI never re-implements the rules.

Every transition in `OrderService` follows one recipe – **lock, validate, mutate together, record history**:
```java
CustomerOrder o = lockOwned(userId, orderId);                 // SELECT … FOR UPDATE
if (!o.getStatus().isPayable()) throw ApiException.conflict("INVALID_ORDER_STATE", …);
… payments.save(attempt); inventory.consume(…); changeStatus(o, PAID, …);   // all in one transaction
```
* **Double-click on Pay:** the second request waits on the row lock, then sees `PAID` and gets `409 INVALID_ORDER_STATE`.
  `CheckoutConcurrencyTest.doubleClickOnPayChargesOnlyOnce` asserts 1×200, 4×409, one `payments` row and stock deducted once.
* **Stale admin screens:** `AdminStatusChangeRequest.expectedCurrentStatus` lets the UI say "I'm acting on a PAID order"; if someone else
  already shipped it, the answer is `409 STALE_ORDER_STATE` with `details.currentStatus`.
* **History:** each change appends to `order_status_history` with `actor` = CUSTOMER / ADMIN / SYSTEM.

## 10. Simulated payment

`payment/PaymentSimulator.java` stands in for a gateway and lives in the backend on purpose: the browser can only *request* a scenario
(`APPROVE | DECLINE | RANDOM` – a demo control, labelled as such in the UI); the outcome that changes order state is decided and
persisted by the server. No card data exists anywhere in the system.

* A **decline is a business outcome, not an HTTP error**: `POST /api/orders/{id}/pay` returns `200` with `payment.status = FAILED`
  and `order.status = PAYMENT_FAILED`. HTTP errors are reserved for "this request itself is invalid" (e.g. order not payable ⇒ 409).
* Each attempt is a `payments` row (`attempt_no`), so retries after a failure keep a history.
* Failure keeps the **reservation**, so a retry cannot lose the stock to someone else; success converts it to a deduction.
* Cancelling a paid order flips the latest successful payment to `REFUNDED` (simulated).

## 11. Reservation expiry (scheduled job)

An unpaid order must not hold stock forever. `ReservationExpiryJob` (`@Scheduled(fixedDelayString = …)`, enabled by `@EnableScheduling`)
finds orders in `PENDING_PAYMENT`/`PAYMENT_FAILED` whose `reservationExpiresAt` has passed and calls `OrderService.expireIfDue(id)` per order.
`expireIfDue` **re-checks under the row lock**, so a payment that commits at the last second wins over the sweeper. The sweep is exposed as
`sweepNow()` so tests call it directly instead of sleeping. With several app instances this is still safe (row lock + re-check).

## 12. Error handling

* Business problems throw `ApiException(status, code, message, details)`; `GlobalExceptionHandler` renders the single `ApiError` shape.
* Bean-validation failures become `VALIDATION_FAILED` with `fieldErrors[]`, which the React forms map back onto inputs.
* Unknown exceptions are logged with a stack trace **server-side** and returned as a generic `INTERNAL_ERROR` – no SQL or stack trace reaches a client.
  `server.error.include-stacktrace=never` covers errors that bypass the advice.
* Clients branch on `code` (stable), never on `message` (human text).

## 13. Testing approach

* Integration tests hit the real filter chain with MockMvc and a real PostgreSQL schema built by Flyway (`orderflow_test`).
  They are **not** `@Transactional`: each request commits for real, which the concurrency tests need (rolled-back test transactions would hide race bugs).
  `AbstractIntegrationTest` truncates all tables before each test.
* Concurrency tests release N threads from a `CountDownLatch` at the same instant and assert *outcomes* (counts of 201/409, rows in tables), not timing.
* Pure unit tests cover the state machine and JWT (tampering, expiry, weak secret).

## 14. Known limitations (say these in an interview – they show judgement)

* Access-token only, 60-minute lifetime, claims trusted until expiry (no per-request user lookup / revocation list).
* Idempotency records are never purged; production would add a retention job.
* Single currency; no taxes, shipping costs, discounts or partial cancellations.
* A paid order can be cancelled by the customer (full simulated refund). A real shop would restrict this by policy.
* Reservation timeout is not extended by payment retries (by design: it is a hold on stock, not on the customer).
* Search uses `LIKE`; for large catalogues use PostgreSQL full-text search or a search engine.

## 14b. Server-driven configuration (nothing hard-coded in the UI)

`config/ConfigController.java` serves `GET /api/config` (public). Currency, locale, order statuses, payment scenarios, sort options,
page sizes, the line-quantity limit, the low-stock threshold and the reservation timeout all come from `application.yml` (`orderflow.*`,
bound by the `AppProperties` record) or from enums (`OrderStatus`, `PaymentScenario`, `ProductSort`). The React app loads it first
(`ConfigProvider`) and builds dropdowns, labels and formatting from it. `ProductSort` is also what validates the `sort` parameter, so the
list the UI shows and the list the server accepts can never drift apart. Seed users come from `orderflow.seed.*` and the demo catalogue
from `seed-products.json` (`DataSeeder`). Controller page-size defaults use `@RequestParam(defaultValue = "${orderflow.shop...}")`.

## 15. Interview questions this project lets you answer with real code

| Question | Where to look |
|---|---|
| How do you prevent overselling under concurrency? | §7, `InventoryRepository.reserve`, `CheckoutConcurrencyTest` |
| Optimistic vs pessimistic locking – when each? | §5.5, `Product @Version`, `OrderRepository.findByIdForUpdate` |
| How do you make a POST idempotent? | §8, `IdempotencyKeyRepository.insertIfAbsent` |
| What is N+1 and how did you avoid it? | §5.2–5.3, `ProductRow`, `@BatchSize` |
| Why `open-in-view=false`? | §5.1 |
| What happens when an exception is thrown mid-transaction? | §6, `CheckoutService` rollback test |
| `@Transactional` self-invocation? | §6, `ReservationExpiryJob` |
| 401 vs 403? Why is CSRF off? | §2.2 |
| JWT trade-offs? Why no refresh token? | §2.1 |
| How do you avoid deadlocks? | §7.3 |
| Why a state machine in an enum? | §9, `OrderStatus` |
| Why are payment declines HTTP 200? | §10 |
| How do you keep schema changes safe? | §3, Flyway + `ddl-auto: none` |
