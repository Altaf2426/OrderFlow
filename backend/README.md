# OrderFlow backend

Java 21 · Spring Boot 3.3 · Spring Security (JWT) · Spring Data JPA/Hibernate · PostgreSQL · Flyway · springdoc OpenAPI.

## Prerequisites
* JDK 21, Maven 3.9+
* PostgreSQL 14+ running locally

## Database setup (once)
```sql
CREATE USER orderflow WITH PASSWORD 'orderflow' CREATEDB;
CREATE DATABASE orderflow OWNER orderflow;        -- application
CREATE DATABASE orderflow_test OWNER orderflow;   -- automated tests
```
Flyway creates the schema (`src/main/resources/db/migration/V1__init.sql`) on first start.

## Run
```bash
cd backend
mvn spring-boot:run
```
Defaults (override with environment variables):

| Variable | Default | Meaning |
|---|---|---|
| `DB_URL` / `DB_USERNAME` / `DB_PASSWORD` | `jdbc:postgresql://localhost:5432/orderflow` / `orderflow` / `orderflow` | database |
| `SERVER_PORT` | `8080` | HTTP port |
| `JWT_SECRET` / `JWT_EXPIRATION_MINUTES` | dev-only placeholder / `60` | **replace the secret** outside your laptop; ≥ 32 bytes |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:*,http://127.0.0.1:*` | comma-separated origin *patterns*; any local Vite port works |
| `SEED_ENABLED` | `true` | create demo users and products on an empty database |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` / `SEED_ADMIN_NAME` | `admin@orderflow.local` / `Admin123!` / `Ada Admin` | seeded admin |
| `SEED_CUSTOMER_EMAIL` / `SEED_CUSTOMER_PASSWORD` / `SEED_CUSTOMER_NAME` | `customer@orderflow.local` / `Customer123!` / `Casey Customer` | seeded customer |
| `RESERVATION_TTL_MINUTES` | `30` | how long unpaid orders hold stock |
| `LOW_STOCK_THRESHOLD` | `5` | "low stock" cut-off for badges and the admin filter |
| `SHOP_CURRENCY` / `SHOP_LOCALE` | `USD` / `en-US` | currency and number/date formatting served to the UI |

The demo catalogue lives in `src/main/resources/seed-products.json` (edit it before the first start to change the demo products).
Java 21 is the target (`java.version` in `pom.xml`); a newer JDK in your IDE also works because the bytecode level stays 21.

* API: http://localhost:8080 · Swagger UI: http://localhost:8080/swagger-ui.html · OpenAPI JSON: http://localhost:8080/v3/api-docs
* Demo logins: `admin@orderflow.local / Admin123!`, `customer@orderflow.local / Customer123!`

## Test
```bash
mvn test
```
Integration tests use the real PostgreSQL database `orderflow_test` (override with `TEST_DB_URL`, `TEST_DB_USERNAME`,
`TEST_DB_PASSWORD`). They are intentionally not run against an in-memory database: the concurrency guarantees
(row locks, `ON CONFLICT`, CHECK constraints) are PostgreSQL behaviour. The suite truncates the tables before each test.

| Test class | Proves |
|---|---|
| `AuthIntegrationTest` | registration/login, validation errors, 401 vs 403 |
| `CatalogueAndCartIntegrationTest` | search/filter/sort/pagination, inactive products, cart stock rules |
| `CheckoutIntegrationTest` | reservation, snapshots, idempotent replay, key reuse, full rollback on stock failure |
| `CheckoutConcurrencyTest` | 8 buyers / 3 units ⇒ exactly 3 orders; 6 duplicate requests ⇒ 1 order; double-click pay ⇒ 1 charge |
| `OrderLifecycleIntegrationTest` | payment success/failure/retry, cancel + restock, ownership, admin transitions, stale state, expiry sweeper |
| `AdminProductIntegrationTest` | role protection, CRUD, optimistic locking, stock adjustment rules |
| `ConfigIntegrationTest` | public `/api/config` content, admin-only sort handling |
| `OrderStatusTest`, `JwtServiceTest` | state-machine and JWT unit tests |

Learning guide that explains the code: [`docs/LEARNING_GUIDE.md`](docs/LEARNING_GUIDE.md). API reference: [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md).

## Package layout
```
com.orderflow
├── config      AppProperties, SecurityConfig, OpenApiConfig, DataSeeder
├── security    JwtService, JwtAuthFilter, SecurityErrorHandlers, AuthUser
├── common      ApiException, ApiError, GlobalExceptionHandler, PageResponse, Texts
├── user        User, AuthService, AuthController
├── product     Product, ProductRow (read model), ProductService, public + admin controllers
├── inventory   Inventory, InventoryRepository (atomic updates), InventoryService, InventoryMovement
├── cart        CartItem, CartService, CartController
├── order       CustomerOrder, OrderStatus, OrderService, CheckoutService, IdempotencyKey, ReservationExpiryJob, controllers
├── payment     Payment, PaymentSimulator, PaymentScenario
└── admin       AdminStatsController
```
