# OrderFlow

E-commerce order and inventory management: **Java 21 / Spring Boot / PostgreSQL** backend and **React / Vite / TypeScript** frontend.
Customers browse, fill a server-side cart, check out (idempotent, with stock reservation), pay through a **simulated** gateway and manage orders.
Admins manage products, stock and fulfilment. No Docker, cloud or CI configuration, and no real payment gateway.

```
orderflow/
├── backend/    Spring Boot API   (README, docs/API_CONTRACT.md, docs/LEARNING_GUIDE.md)
├── frontend/   React SPA         (README)
├── docs/       INTERVIEW_GUIDE.md  <- start here for interview preparation
└── scripts/    e2e-smoke.mjs (real end-to-end run) · check_contract.py (frontend vs backend contract)
```

## Quick start
1. **PostgreSQL**: create the role and databases (`backend/README.md`): `orderflow` and `orderflow_test`.
2. **Backend**: `cd backend && mvn spring-boot:run` → http://localhost:8080 (Swagger UI at `/swagger-ui.html`). An empty DB is seeded from `seed-products.json` and `orderflow.seed.*`.
3. **Frontend**: `cd frontend && npm install && npm run dev` → http://localhost:5173. If the backend is unreachable the UI says so and tells you what to check.
4. **Prove it works end to end**: `node scripts/e2e-smoke.mjs` (backend must be running). Logins: `customer@orderflow.local / Customer123!`, `admin@orderflow.local / Admin123!`.

**Important:** never run `npm audit fix --force` in `frontend/`. It upgrades major versions and breaks installs, the build and form validation (details in `frontend/README.md`). Dependencies are pinned on purpose.

## Nothing is hard-coded
The UI gets currency, locale, order statuses, sort options, payment scenarios, page sizes and limits from `GET /api/config`; the backend address comes from `VITE_API_BASE_URL`; all backend settings (DB, JWT, CORS, seed users, timeouts) are environment variables with documented defaults; demo products live in `seed-products.json`. See `docs/INTERVIEW_GUIDE.md` §5.4.

## Documentation
| File | Purpose |
|---|---|
| `docs/INTERVIEW_GUIDE.md` | project explained end to end, run/troubleshoot guide, 120 interview questions with answers |
| `backend/docs/LEARNING_GUIDE.md` | the advanced concepts explained with the actual code |
| `backend/docs/API_CONTRACT.md` | every endpoint, DTO, status code and error code |
| `backend/README.md`, `frontend/README.md` | setup, configuration, tests |

## Verification status (what was and was NOT run by me)
| Check | Result |
|---|---|
| Frontend clean install from the lockfile, strict type-check, production build | passed |
| Frontend tests | **87 / 87 passed** |
| Frontend ⇄ backend contract (`scripts/check_contract.py`) | passed: 29 endpoints, 20 DTOs, 7 enums match the Java source |
| End-to-end smoke script logic | passed 15/15 against a throwaway stub (script validated, not the backend) |
| Backend schema applied to real PostgreSQL 16; concurrency SQL reproduced with parallel sessions | passed |
| Backend Java: JDK parse check + project-reference check (75 files) | no syntax errors, all references resolve |
| Backend compiled on **your** machine (previous version) | yes: 101 class files at Java 21 level |
| Backend `mvn test` (34 tests) and running the real backend | **NOT RUN by me** (no access to Maven Central in my environment) |

Run `mvn test` and `node scripts/e2e-smoke.mjs` once on your machine. If anything fails, send me the output and I will fix it.
