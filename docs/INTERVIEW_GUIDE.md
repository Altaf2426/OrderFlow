# OrderFlow: Interview Guide

Everything you need to present and defend this project: what it is, how it works end to end, how to run and fix it, and 100+ likely
questions with answers that point at the real code. Read sections 1 to 6 once, then drill section 8.

---

## 1. The project in one minute

**OrderFlow** is a full-stack e-commerce order and inventory system.

* **Customer:** register, log in, search/filter/sort a catalogue, keep a cart, check out, pay through a **simulated** gateway (decline and retry supported), track and cancel orders.
* **Admin:** overview metrics, product CRUD and deactivation, audited stock adjustments, order search, ship / deliver / cancel.
* **Engineering focus:** no overselling under concurrency, idempotent checkout, an explicit order state machine, secure stateless auth, one error contract, tests against a real PostgreSQL.

**Pitch to memorise:**
> "OrderFlow is a Java 21 / Spring Boot and React TypeScript e-commerce system. I focused on correctness: stock can't be oversold even when many users buy the last item at once, checkout is idempotent so a double click or retry never creates two orders, and orders follow a strict state machine. Inventory uses a single atomic conditional UPDATE, idempotency uses PostgreSQL's ON CONFLICT, and order transitions use row locks. The UI hard-codes nothing: currency, statuses, sort options and limits come from a backend config endpoint. There are integration tests that run concurrency scenarios against real PostgreSQL, and an end-to-end script that walks the journey from sign-up to a shipped order."

## 2. Tech stack and why

| Layer | Choice | Why (be ready to say) |
|---|---|---|
| Language/runtime | Java 21 | LTS, records, switch expressions, pattern features |
| Framework | Spring Boot 3.3 | convention over configuration, security/data/validation starters |
| Database | PostgreSQL | transactions, row locks, `ON CONFLICT`, CHECK constraints |
| Schema | Flyway (`ddl-auto: none`) | versioned, reviewable, repeatable schema changes |
| Persistence | Spring Data JPA / Hibernate 6 | productivity; hand-written JPQL where correctness matters |
| Security | Spring Security + JWT (jjwt), BCrypt | stateless API, scalable, standard |
| API docs | springdoc OpenAPI | Swagger UI generated from controllers |
| Frontend | React 18, Vite, TypeScript (strict) | typed UI, fast dev server |
| Server state | TanStack Query | caching, loading/error states, invalidation |
| HTTP | Axios + interceptors | central auth header and error normalisation |
| Forms | React Hook Form + Zod | typed validation, field-level errors |
| Styling | Tailwind CSS | consistent design tokens |
| Tests | JUnit 5 + MockMvc + real PostgreSQL; Vitest + Testing Library | realistic concurrency tests; component behaviour tests |

## 3. Architecture

```
 Browser (React SPA)                         Spring Boot API                              PostgreSQL
 ┌───────────────────────┐   HTTPS/JSON     ┌──────────────────────────────┐            ┌──────────────┐
 │ pages → hooks → api/  │ ───────────────► │ SecurityFilterChain          │            │ users        │
 │ Axios client          │  Authorization:  │  └ JwtAuthFilter             │            │ products     │
 │  · token header       │  Bearer <JWT>    │ Controllers (HTTP only)      │            │ inventory    │
 │  · 401 → logout once  │                  │ Services (@Transactional)    │  JDBC      │ cart_items   │
 │  · error normaliser   │ ◄─────────────── │ Repositories (JPA/JPQL)      │ ─────────► │ orders ...   │
 │ ConfigProvider        │  ApiError JSON   │ GlobalExceptionHandler       │            │ idempotency… │
 └───────────────────────┘                  └──────────────────────────────┘            └──────────────┘
```
Backend packages: `config`, `security`, `common`, `user`, `product`, `inventory`, `cart`, `order`, `payment`, `admin`.
Frontend folders: `api`, `auth`, `config`, `components`, `hooks`, `pages`, `utils`, `test`.

## 4. The end-to-end journey (what happens at every step)

| # | User action | Frontend | Backend | Database effect |
|---|---|---|---|---|
| 0 | open the site | `ConfigProvider` calls `GET /api/config` | `ConfigController` | none |
| 1 | register | `POST /api/auth/register` | validate, BCrypt, save CUSTOMER, issue JWT | row in `users` |
| 2 | log in | `POST /api/auth/login`, token in sessionStorage | verify BCrypt, issue JWT | none |
| 3 | browse | `GET /api/products?q&category&sort&page` | single JPQL query joining stock (no N+1) | none |
| 4 | add to cart | `POST /api/cart/items` | checks active + available, native upsert | `cart_items` upsert |
| 5 | place order | `POST /api/checkout` + `Idempotency-Key` | claim key, validate cart, create order + item snapshots, **reserve stock atomically**, clear cart | `idempotency_keys`, `orders`, `order_items`, `inventory.reserved`, `inventory_movements`, history |
| 6 | pay (decline) | `POST /api/orders/{id}/pay` scenario DECLINE | row lock, simulator decides, order `PAYMENT_FAILED` | `payments` attempt 1, history |
| 7 | retry pay (approve) | same endpoint | row lock, consume reservation, order `PAID` | `payments` attempt 2, `on_hand` and `reserved` drop |
| 8 | admin ships | `PATCH /api/admin/orders/{id}/status` | validates transition + `expectedCurrentStatus` | status + history |
| 9 | customer cancels shipped | `POST /api/orders/{id}/cancel` | `409 INVALID_ORDER_STATE` | none |

Order states: `PENDING_PAYMENT → PAID → SHIPPED → DELIVERED`; `PENDING_PAYMENT → PAYMENT_FAILED → (retry)`; cancel allowed from `PENDING_PAYMENT`, `PAYMENT_FAILED`, `PAID`.

## 5. Run it, verify it, fix it

### 5.1 Prerequisites
JDK 21+, Maven 3.9+, Node 20+, PostgreSQL 14+.

### 5.2 One-time database setup
```sql
CREATE USER orderflow WITH PASSWORD 'orderflow' CREATEDB;
CREATE DATABASE orderflow OWNER orderflow;
CREATE DATABASE orderflow_test OWNER orderflow;
```

### 5.3 Start everything
```bash
cd backend  && mvn spring-boot:run          # http://localhost:8080  (Swagger: /swagger-ui.html)
cd frontend && npm install && npm run dev   # http://localhost:5173
```
Demo logins: `customer@orderflow.local / Customer123!` and `admin@orderflow.local / Admin123!`.

### 5.3b Prove it works end to end (30 seconds)
With the backend running: `node scripts/e2e-smoke.mjs`. It performs real HTTP calls through the full journey (register, login, browse, cart, checkout, idempotent retry, declined then approved payment, admin stock check, ship, cancel rules, ownership) and prints PASS/FAIL per step.
Run tests: `cd backend && mvn test` (needs `orderflow_test`), `cd frontend && npm test` (87 tests), `python3 scripts/check_contract.py` (frontend vs backend contract).

### 5.4 What is configurable (nothing is hard-coded)

| What | Where to change | Default |
|---|---|---|
| Backend URL used by the UI | `frontend/.env.local` → `VITE_API_BASE_URL` | `http://localhost:8080` |
| DB connection | env `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | local `orderflow` |
| JWT secret / lifetime | env `JWT_SECRET`, `JWT_EXPIRATION_MINUTES` | dev placeholder / 60 |
| Allowed browser origins | env `CORS_ALLOWED_ORIGINS` (patterns) | any `localhost` / `127.0.0.1` port |
| Currency, locale | env `SHOP_CURRENCY`, `SHOP_LOCALE` | `USD`, `en-US` |
| Reservation timeout, low-stock level | env `RESERVATION_TTL_MINUTES`, `LOW_STOCK_THRESHOLD` | 30, 5 |
| Page sizes | `application.yml` → `orderflow.shop.*` | 12 / 10 / 15 |
| Demo users | env `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, … or `SEED_ENABLED=false` | seeded |
| Demo products | `backend/src/main/resources/seed-products.json` | 14 items |
| Order statuses, sort options, payment scenarios | Java enums `OrderStatus`, `ProductSort`, `PaymentScenario` (published via `/api/config`) | |

Intentionally still in code (say this if asked): validation limits that mirror DB constraints (e.g. quantity 1 to 99 is also a CHECK constraint), and the `Idempotency-Key` format. They are business invariants, defined once on the backend and exposed to the UI where relevant.

### 5.5 Troubleshooting (real problems, real fixes)

| Symptom | Cause | Fix |
|---|---|---|
| UI shows "Can't reach the OrderFlow server" | backend down, wrong URL, or CORS | start the backend; check `VITE_API_BASE_URL`; add the origin to `CORS_ALLOWED_ORIGINS` |
| Backend fails: "password authentication failed" / "database does not exist" | DB or role missing | run section 5.2 or set `DB_*` |
| `npm install` fails with `ERESOLVE` (vite vs plugin-react) | someone ran `npm audit fix --force` | delete `node_modules` + `package-lock.json`, restore the repo's `package.json`, `npm install` |
| Build error `invalid_type_error does not exist` or forms throw `ZodError` | Zod 4 + resolvers 3 mismatch (same cause) | same fix; versions are pinned on purpose |
| Backend: "Unsupported Database: PostgreSQL 17" warning | Flyway older than your PG | warning only; works |
| 401 right after login | token expired or clock skew | log in again; check `JWT_SECRET` is stable between restarts |
| 403 on admin pages | logged in as CUSTOMER | log in as the admin account |
| Test failures about DB | `orderflow_test` missing | create it (5.2) |
| IntelliJ uses JDK 26 | fine | bytecode target stays Java 21 |

## 6. Design decisions you should be able to defend

1. **Atomic UPDATE for stock** instead of read-then-write (no race window).
2. **Idempotency key + unique index** instead of "check if order exists" (which races).
3. **Pessimistic lock on orders, optimistic version on products**: contention level decides.
4. **State machine in an enum**: one place for transition rules; API exposes `canPay` / `canCancel` so the UI never re-implements them.
5. **Payment decline = HTTP 200** with `payment.status=FAILED`; HTTP errors are for invalid requests.
6. **Server-side cart and totals**: the client total is only an estimate.
7. **Snapshots** of name/price in order items.
8. **DTO records**, never entities, in the API.
9. **No refresh token**: smaller attack surface, simpler client, 60-minute access token.
10. **Config endpoint**: single source of truth for lists/limits.

## 7. Verification status (be honest about it)

Frontend: strict type-check, production build and 87 tests pass. Contract script: every frontend endpoint, DTO field and enum matches the Java source. Backend schema was applied to real PostgreSQL and the concurrency SQL was reproduced with parallel sessions. The backend was compiled by you in IntelliJ (Java 21 class files produced). Run `mvn test` and the smoke script once on your machine before the interview so you can say "I ran them".

---

## 8. Questions and answers

### A. Project and design

1. **Describe the project.** See section 1. Lead with the problems it solves (overselling, duplicates, state), then the stack.
2. **What was the hardest part?** Concurrency in checkout: guaranteeing that N buyers of the last unit produce exactly one order, with no deadlocks and no partial state on failure.
3. **Why a monolith?** At this size one transaction can cover order + stock + idempotency. Microservices would force sagas/eventual consistency. Packages are modular so it can be split later.
4. **Why a server-side cart?** Stock/price validation, cross-device persistence, one authoritative total.
5. **Why DTOs?** Stable API contract, no lazy-loading or sensitive-field leaks, independent evolution of schema and JSON.
6. **Why records for DTOs?** Immutable, concise, work with Jackson and validation.
7. **Why snapshots in `order_items`?** Price/name changes must not rewrite history; tested in `CheckoutIntegrationTest`.
8. **Why is currency a config value?** Display concerns shouldn't be compiled into the UI; `GET /api/config` serves it, `Intl.NumberFormat` formats it.
9. **What would you change first?** Add refresh-token rotation or HttpOnly cookies, idempotency-key cleanup, a real payment provider with webhooks, API versioning, search via PostgreSQL full-text.
10. **How would you scale it?** Stateless instances behind a load balancer, read replicas, cache the catalogue (Redis), queue for emails/payment webhooks, TTL job for idempotency keys.

### B. Java and Spring Boot

11. **What does `@SpringBootApplication` do?** Combines `@Configuration`, `@EnableAutoConfiguration`, `@ComponentScan`.
12. **How does dependency injection work here?** Constructor injection of final fields; Spring resolves beans by type. Easier to test, no hidden state.
13. **`@Component` vs `@Service` vs `@Repository` vs `@RestController`?** All stereotypes of beans; `@Repository` adds exception translation, `@RestController` = `@Controller` + `@ResponseBody`.
14. **How is configuration managed?** `application.yml` with env-var placeholders and `@ConfigurationProperties` record (`AppProperties`); type-safe, validated at startup.
15. **How do `@Transactional` rollbacks work?** Proxy-based; rollback on `RuntimeException`/`Error` by default (checked exceptions don't roll back unless configured). `CheckoutService` relies on this to undo reservations.
16. **Self-invocation problem?** Calls inside the same class bypass the proxy so `@Transactional` is ignored. `ReservationExpiryJob` calls `OrderService` (another bean) for per-order transactions.
17. **Propagation types?** REQUIRED (default), REQUIRES_NEW, MANDATORY, SUPPORTS... I use MANDATORY on `InventoryService`.
18. **`readOnly = true`?** Hint for no dirty checking/flush; used on queries.
19. **Bean validation?** `@Valid` + constraint annotations on DTO records; failures become `VALIDATION_FAILED` with `fieldErrors`.
20. **Global exception handling?** `@RestControllerAdvice` (`GlobalExceptionHandler`), scoped with `basePackages` so it doesn't interfere with springdoc.
21. **Why a custom `ApiException`?** Carries HTTP status, stable machine code and optional details, so clients branch on `code`.
22. **`@Scheduled`?** `ReservationExpiryJob` with `fixedDelayString` from config, enabled via `@EnableScheduling`.
23. **Records vs classes for entities?** Entities need a no-arg constructor, mutability and proxies, so they're classes; DTOs are records.
24. **Why constructor injection over field injection?** Immutability, explicit dependencies, testability without reflection.
25. **What are Spring profiles?** Environment-specific config; tests use `application-test.yml`.
26. **How does `open-in-view=false` affect code?** DTOs must be built inside the service transaction.
27. **Checked vs unchecked exceptions?** Unchecked for business errors (clean signatures, automatic rollback).
28. **How do you use Java 21 features?** Records, switch expressions (`OrderStatus.canAdminTransitionTo`), text blocks, `HexFormat`.
29. **`equals`/`hashCode` on entities?** Not overridden here (identity per session); with sets of entities you'd base them on business keys.
30. **What is `Optional` for?** Explicit absence on repository lookups; not used for fields/params.

### C. Security

31. **JWT flow?** Login verifies BCrypt, returns signed token (sub, email, role, exp). Each request: `JwtAuthFilter` verifies and sets the `SecurityContext`.
32. **JWT trade-offs?** Stateless/scalable, but hard to revoke and claims are trusted until expiry. Mitigation: short lifetime.
33. **Why no refresh token?** Rotation/revocation complexity and refresh-loop bugs; 60-min token, re-login on 401.
34. **401 vs 403?** 401 unauthenticated, 403 authenticated but forbidden. Filter-level, so `SecurityErrorHandlers` writes JSON.
35. **Why disable CSRF?** Header-based tokens aren't sent automatically by browsers and there's no session. With cookies you'd keep CSRF on.
36. **CORS explained?** Browser policy; server lists allowed origins/headers. I use origin *patterns* and expose `Idempotent-Replay`.
37. **Why BCrypt?** Adaptive, salted, slow by design.
38. **Account enumeration?** Same error for unknown email and wrong password.
39. **Where is the JWT stored and what's the risk?** `sessionStorage`; XSS can read any web storage. Mitigations: short expiry, React escaping, no `dangerouslySetInnerHTML`; better: HttpOnly SameSite cookie + CSRF protection.
40. **Is hiding admin links in React secure?** No, UX only; `/api/admin/**` is protected by `hasRole("ADMIN")`.
41. **Why 404 for other users' orders?** Avoid revealing existence.
42. **How do you protect against SQL injection?** Parameterised JPQL/native queries; sort is whitelisted via an enum.
43. **Secrets management?** Env vars; dev default only for local; constructor rejects secrets under 32 bytes.
44. **Mass assignment?** DTOs expose only allowed fields; role can't be set on registration.
45. **What headers/hardening would you add?** CSP, HSTS, rate limiting and lockout on login, audit logging.

### D. JPA / Hibernate / SQL

46. **N+1?** One query for a list then one per row. Fixed with `@BatchSize` on `CustomerOrder.items` and join projections (`ProductRow`).
47. **Lazy vs eager?** Lazy by default for collections; map to DTOs inside the transaction.
48. **Entity vs projection?** Projections (constructor expressions) for read models; entities for writes.
49. **Optimistic vs pessimistic locking?** `@Version` (no lock, detect conflict) vs `SELECT … FOR UPDATE` (block). Optimistic for rare conflicts (admin edits), pessimistic for hot rows (pay double-click).
50. **Why bulk updates for stock?** Atomic and race-free; but they bypass the persistence context (stale entities), so I never load and modify the same inventory in one transaction.
51. **Why not `clearAutomatically`?** It would detach the order/idempotency entities checkout still needs.
52. **Why `CustomerOrder`?** `ORDER` is a reserved word.
53. **Flyway vs `ddl-auto`?** Versioned, reviewable; Hibernate never alters the schema.
54. **Why `numeric(12,2)`/`BigDecimal`?** Exact money arithmetic.
55. **Which indexes and why?** `orders(user_id, id desc)`, `orders(status)`, partial index on `reservation_expires_at`, `inventory_movements(product_id, id desc)`.
56. **What constraints protect data?** CHECK (`reserved <= on_hand`), UNIQUE (cart line, idempotency key, payment attempt), FKs, enum CHECKs.
57. **Isolation level?** PostgreSQL default READ COMMITTED; correctness comes from atomic statements and locks, not SERIALIZABLE.
58. **Specification API?** Dynamic admin order filters (`OrderService.adminList`).
59. **Why sentinel values in JPQL filters?** `:p is null` is fragile with PostgreSQL untyped nulls.
60. **Pagination?** Two queries (page + count) assembled into `PageImpl`; page size clamped to 1..100.
61. **Why are IDs `bigserial`/IDENTITY?** Simple, DB-generated; trade-off: no JDBC insert batching.
62. **What does Hibernate's first-level cache mean for bulk updates?** Cached entities don't see bulk changes.

### E. Concurrency and consistency

63. **How do you prevent overselling?** One statement: `UPDATE inventory SET reserved = reserved + :qty WHERE product_id = :id AND (on_hand - reserved) >= :qty`; 0 rows means insufficient stock.
64. **Why does it work?** PostgreSQL locks the row during the statement; competitors wait then re-evaluate the WHERE on the latest value.
65. **How is it tested?** `CheckoutConcurrencyTest`: 8 threads released by a `CountDownLatch`, stock 3 ⇒ exactly 3×201 and 5×409, `reserved = 3`.
66. **Deadlocks?** All transactions lock inventory rows in ascending product-id order.
67. **What if two admins edit a product?** `@Version`; the stale one gets `409 STALE_PRODUCT`.
68. **Double-click on Pay?** Row lock serialises; second sees `PAID` and gets 409; the UI also disables the button and uses a `useRef` guard.
69. **Reservation model?** `on_hand`, `reserved`, `available = on_hand − reserved`; consume at payment, release on cancel/expiry, restock after paid-cancel.
70. **Why expire reservations?** Unpaid orders must not hold stock forever; job re-checks under lock so a last-second payment wins.
71. **Is the expiry job safe with multiple instances?** Yes: row lock + re-check; worst case a no-op.
72. **What's an inconsistency you prevented?** "Stock moved but order not saved": `InventoryService` is MANDATORY-transactional.

### F. Idempotency

73. **Define idempotency.** Repeating a request has the same effect as doing it once.
74. **How is checkout idempotent?** `Idempotency-Key` header; `INSERT … ON CONFLICT (user_id, idem_key) DO NOTHING` claims it; replay returns the original order (200 + `Idempotent-Replay: true`); different payload ⇒ 422.
75. **Concurrent duplicates?** The second insert blocks on the unique index until the first commits, then does nothing and returns the first order. Test: 6 simultaneous requests ⇒ 1×201, 5×200, one order row.
76. **What if checkout fails?** Everything rolls back including the key, so the same key can be retried after fixing the cart.
77. **Where does the client create the key?** `utils/checkoutAttempt.ts`: reused on retry/reload, replaced when details change or after success.
78. **Why hash the payload?** To detect key reuse with different data.
79. **Which HTTP methods need it?** POST (non-idempotent). GET/PUT/DELETE are idempotent by definition.
80. **Limitations?** Records never purged; add a retention job.

### G. Order flow and payment

81. **Explain the state machine.** Section 4; rules live in `OrderStatus`.
82. **Why can't admins mark orders PAID?** Payment state comes only from the payment flow.
83. **Why simulate payment in the backend?** Keeps decisions server-side and demonstrates the flow without a real gateway; the UI only requests a scenario.
84. **Why does a decline return 200?** It's a valid business outcome.
85. **How would you integrate Stripe?** Replace `PaymentSimulator`, use payment intents + webhooks, idempotency keys on the gateway call, and never call the network while holding the order lock.
86. **Stale data on screens?** Server validates current state (`INVALID_ORDER_STATE`); admin sends `expectedCurrentStatus` (`STALE_ORDER_STATE`); UI refetches.
87. **Order history?** `order_status_history` with actor (CUSTOMER/ADMIN/SYSTEM).
88. **Refunds?** Cancelling a paid order marks the payment `REFUNDED` (simulated) and restocks.

### H. REST API design

89. **Status codes used?** 200, 201, 400, 401, 403, 404, 409, 422, 500 (table in `API_CONTRACT.md`).
90. **409 vs 422?** 409 = conflicts with current state (stock, status); 422 = well-formed but semantically invalid (empty cart, key reuse).
91. **Pagination contract?** `page` (0-based), `size` (clamped), envelope with `totalElements`, `totalPages`.
92. **Error format?** One `ApiError` with `code`, `message`, `fieldErrors`, `details`; no stack traces.
93. **Versioning?** Not yet; would add `/api/v1` or media types.
94. **How is the API documented?** springdoc OpenAPI + `API_CONTRACT.md`.
95. **Why a `/api/config` endpoint?** Avoid duplicating lists/limits across client and server.
96. **PUT vs PATCH?** PUT replaces product details; PATCH changes only order status.

### I. Testing

97. **Backend strategy?** MockMvc through the real security chain against real PostgreSQL; non-transactional tests so concurrency is real; truncate tables per test.
98. **Why not H2?** Locks, `ON CONFLICT`, constraints behave differently.
99. **Why not Testcontainers?** Docker was out of scope; it'd be my next step for CI.
100. **Frontend strategy?** Vitest + Testing Library; only `src/api/*` is mocked, router/auth/forms/query are real; the Axios client has separate tests with a fake adapter.
101. **What do the frontend tests prove?** Validation, filtering, cart rules, checkout key reuse and duplicate-click protection, payment success/failure, cancellation, 401/403 handling, admin-only UI, config-driven rendering.
102. **How do you test concurrency?** Latch-released threads asserting outcomes, not timing.
103. **What is the contract script?** `scripts/check_contract.py` parses Java records/enums/controllers and TS types/calls; it caught a real `itemCount` mismatch.
104. **What is the smoke script?** `scripts/e2e-smoke.mjs`: real HTTP end-to-end journey against a running backend.

### J. Frontend

105. **Why TanStack Query?** Cache, dedupe, loading/error states, invalidation after mutations.
106. **Axios interceptors?** Request: attach token. Response: normalise to `ApiError`; on 401 with a token log out once, never retry.
107. **How do you avoid refresh loops?** There is no refresh; the 401 handler is idempotent and requests aren't replayed.
108. **How do forms validate?** Zod schema + React Hook Form resolver; server `fieldErrors` mapped back to inputs.
109. **Protected routes?** `RequireAuth` and `RequireRole` (UX only).
110. **How do you prevent duplicate submits?** Disabled button, `useRef` in-flight guard, idempotency key for checkout.
111. **What happens when the backend is down?** `ConfigProvider` shows a diagnostic screen with the API URL and checklist.
112. **Why useMutation `onSuccess` with `setQueryData`?** The server's response is the truth; no local guessing.
113. **Accessibility?** Labelled inputs, `aria-invalid`/`aria-describedby`, dialog roles and Escape/focus handling, reduced motion.
114. **State management?** Server state in React Query, auth/config in context, form state in RHF; no Redux needed.

### K. Behavioural and tricky

115. **Did you build this alone? AI usage?** Be honest: you used AI assistance for scaffolding, but you can explain and modify every part. Prove it by walking the code.
116. **A bug you hit?** Strong story: running `npm audit fix --force` upgraded majors (Zod 4, React Router 7, Vite 8, Vitest 5) and broke installs, build and form validation. Lesson: read advisories for exploitability, pin dependencies, don't force-upgrade, verify with tests.
117. **How did you verify correctness?** Tests at three levels, a contract script, a smoke script, and reproducing concurrency in plain SQL.
118. **What would you do if prod oversold?** Check `inventory_movements`, order history, DB constraint errors; add alerts on negative available.
119. **What are the known limitations?** Section 7 of `LEARNING_GUIDE.md`.
120. **If you don't know an answer?** Say what you do know, reason aloud, and offer where you'd look.

---

## 9. Concept → file cheat sheet

| Concept | File |
|---|---|
| Atomic inventory | `backend/.../inventory/InventoryRepository.java` |
| Idempotent checkout | `order/CheckoutService.java`, `IdempotencyKeyRepository.java` |
| State machine | `order/OrderStatus.java` |
| Row locks and transitions | `order/OrderService.java`, `OrderRepository.findByIdForUpdate` |
| Optimistic lock | `product/Product.java`, `ProductService.update` |
| Expiry job | `order/ReservationExpiryJob.java` |
| JWT / security | `security/*`, `config/SecurityConfig.java` |
| Errors | `common/GlobalExceptionHandler.java`, `frontend/src/api/errors.ts` |
| No N+1 | `ProductRepository`, `ProductRow`, `CustomerOrder.items @BatchSize` |
| Server-driven config | `config/ConfigController.java`, `frontend/src/config/ConfigContext.tsx` |
| Seed data | `config/DataSeeder.java`, `seed-products.json` |
| Concurrency tests | `src/test/.../CheckoutConcurrencyTest.java` |
| Axios client | `frontend/src/api/client.ts` |
| Idempotency key (UI) | `frontend/src/utils/checkoutAttempt.ts` |
| Smoke / contract scripts | `scripts/e2e-smoke.mjs`, `scripts/check_contract.py` |

**Answer pattern for any technical question:** problem → why the naive approach fails → what I did → how I tested it.
