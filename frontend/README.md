# OrderFlow frontend

React 18 · Vite 5 · TypeScript (strict) · React Router 6 · Axios · TanStack Query 5 · React Hook Form + Zod · Tailwind CSS 3 · Vitest + React Testing Library.

## Run locally
Prerequisites: Node 20+ and the OrderFlow backend running on `http://localhost:8080` (see `../backend/README.md`).

```bash
cd frontend
npm install
cp .env.example .env.local      # optional: only needed if the backend is NOT at http://localhost:8080
npm run dev                     # http://localhost:5173
```

| Script | What it does |
|---|---|
| `npm run dev` | dev server with hot reload |
| `npm run build` | strict type-check (`tsc --noEmit`) then production bundle in `dist/` |
| `npm test` | all Vitest suites once |
| `npm run typecheck` | type-check only |

### Connecting to the Spring Boot backend
* `VITE_API_BASE_URL` (in `.env.local`) is the only setting. Default: `http://localhost:8080`. No trailing slash.
* The backend must allow the frontend's origin: `CORS_ALLOWED_ORIGINS` defaults to `http://localhost:5173`. If you run the UI on another origin/port, set that variable when starting the backend.
* Demo logins (created by the backend seeder on an empty DB): `customer@orderflow.local / Customer123!` and `admin@orderflow.local / Admin123!`.
* The UI shows only live backend data, and takes currency, locale, order statuses, sort options, payment scenarios, page sizes and quantity limits from `GET /api/config` (see `src/config/ConfigContext.tsx`). There are no mock data sources in the application code; test fixtures live in `src/test/` and are never imported by the app.

## Structure
```
src/
├── api/          client.ts (Axios instance + interceptors), errors.ts (normalisation), types.ts (DTOs), one service module per domain
├── auth/         AuthContext, route guards (RequireAuth / RequireRole), tokenStorage
├── components/   ui/ (Button, Field, Modal/ConfirmDialog, Toast, Pagination, states…), layout/, orders/
├── hooks/        useCart (+ actions), useDebouncedValue
├── pages/        customer pages, pages/admin/ for the role-protected area
├── utils/        format, schemas (Zod), checkoutAttempt (idempotency keys), forms
└── test/         Vitest suites, fixtures (test-only), render helper
```

## How it integrates with the API
* **Contract:** `src/api/types.ts` mirrors the backend DTO records; `../scripts/check_contract.py` verifies every endpoint path, DTO field and enum value against the Spring source (`python3 scripts/check_contract.py` from the repository root).
* **Auth:** `Authorization: Bearer <JWT>` added by an Axios request interceptor. After a reload the app asks `/api/auth/me` who the token belongs to.
* **401 / 403:** a 401 on a protected call (with a token) signs the user out once, clears cached data and sends them to the sign-in page with an explanation. The failed request is **never retried**, so there are no refresh loops and no replayed non-idempotent requests. A 403 is shown as "Not allowed" without signing out. Admin pages are also gated by role in the UI, but this is UX only: the backend enforces the real rule.
* **Errors:** every failure becomes one `ApiError` (`code`, `message`, `fieldErrors`, `details`). Network failures, timeouts, non-JSON bodies and 5xx responses get fixed customer-friendly text; backend internals never reach the screen. Field errors from the server are mapped back onto form inputs.
* **Checkout idempotency:** one `Idempotency-Key` per logical attempt (`utils/checkoutAttempt.ts`). It is reused for retries (network error, double click, reload) and replaced only when the delivery details change or after the order exists. A synchronous in-flight guard plus a disabled button prevent double submits.
* **Payment:** the UI labels it "simulated", asks for no card data, and only shows the result returned by `POST /api/orders/{id}/pay`. The radio group is a demo control that tells the *backend's* simulator what to return.
* **Money:** totals in the cart/checkout are labelled estimates; the order's `totalAmount` from the server is authoritative. Buttons for paying/cancelling follow the backend's `canPay` / `canCancel` flags.

## Token storage and XSS (read this)
The JWT is kept in **`sessionStorage`**. Web storage is readable by any script running on the page, so a successful XSS attack could steal the token; `localStorage` and `sessionStorage` are **not** secure storage. Mitigations in this project: sessionStorage rather than localStorage (cleared on tab close, not shared across tabs), a 60-minute access token with no refresh token, React's default output escaping with no `dangerouslySetInnerHTML`, no secrets or passwords persisted, and the token only sent to the configured API origin. For higher assurance, move the token to an `HttpOnly; SameSite` cookie issued by the backend (which then needs CSRF protection and a CSP). See `src/auth/tokenStorage.ts`.

## Tests
`npm test` runs 87 tests in 10 files. Only the network edge (`src/api/*`) is mocked; routing, auth provider, guards, forms, React Query and components are real.

| File | Covers |
|---|---|
| `auth.test.tsx` | login/registration validation, server errors, token storage |
| `catalogue.test.tsx` | loading skeletons, filters, sort, debounced search, pagination, empty/error/retry, unavailable products, add-to-cart |
| `cart.test.tsx` | quantity changes, stock errors, flagged lines, remove/clear with confirmation, estimate labelling |
| `checkout.test.tsx` | single submit with key, double-click protection, key reuse on retry, new key on changed details, stock/validation/5xx errors |
| `payment.test.tsx` | simulated labelling, no card fields, processing state, success, failure + retry, duplicate clicks, stale state, network failure |
| `orders.test.tsx` | history, filter, detail, cancel with confirmation, invalid-transition handling, 404 |
| `guards-admin.test.tsx` | unauthenticated/forbidden states, admin-only UI, expired session, admin overview/products/stock/orders |
| `config.test.tsx` | server-driven config: backend-unreachable diagnostic screen, currency/locale, sort and scenario lists, page size, limits |
| `api-client.test.ts` | token header, 401 logout-once/no-retry, 403, network failure, 5xx, malformed body, error normalisation |
| `checkoutAttempt.test.ts` | idempotency-key lifecycle |

## Dependencies are pinned. Do NOT run `npm audit fix --force`
`package.json` uses exact versions that were installed and tested together. `npm audit fix --force` upgrades major versions
(react-router 7, zod 4, vite 8, vitest 5) and breaks this project: `npm install` fails with `ERESOLVE`
(vite 8 vs `@vitejs/plugin-react` 4), the build fails (`invalid_type_error` was removed in Zod 4), and
`@hookform/resolvers` 3 cannot read Zod 4 errors, so any invalid form input throws instead of showing a message.
If you already did it: delete `node_modules` and `package-lock.json`, restore `package.json` from this repository and run `npm install`.
`.npmrc` sets `legacy-peer-deps=false` so conflicts are never silently ignored.

## Known dependency advisories
`npm audit` reports two issues whose fixes need major upgrades (react-router 7, zod 4): an open-redirect advisory for links with attacker-controlled targets (this app only navigates to internal paths it sets itself) and SSR hydration (not used), and a Zod memory-exhaustion advisory for oversized collections (the forms validate only short strings and numbers). Plan an upgrade when convenient.

## Design notes
One typeface (IBM Plex Sans, bundled via `@fontsource`, so it works offline), cool slate neutrals with a single deep-teal brand colour, amber/red reserved for stock and error signals, and category-tinted monogram tiles instead of stock photos (the API has no images). Keyboard focus is always visible, forms use labelled inputs with `aria-invalid`/`aria-describedby`, dialogs trap Escape and restore focus, and `prefers-reduced-motion` is respected.
