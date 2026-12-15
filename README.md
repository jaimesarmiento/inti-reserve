# Inti Reserve

Online booking and returning customers for barbershops and beauty salons in Peru.

**[Live demo → inti.jaimesarmiento.dev](https://inti.jaimesarmiento.dev)** · no account needed, the data is simulated in your browser

![Agenda of a barbershop with two barbers, showing the day's bookings by status](docs/images/agenda.png)

> Not just a calendar: it helps a business fill its agenda, reduce no-shows and win back the customers who are due for their next visit.

A portfolio project, built as a real product: multi-tenant API, database-level guarantees, accessibility checks and end-to-end tests. The product (UI, URLs, messages) is in Spanish for its Peruvian users; the code, tests and docs are in English.

## What it solves

- **Customers book themselves** from a link, without an app or an account, and can reschedule or cancel from their own link.
- **Fewer no-shows:** deposits only for new customers or those who missed a booking, unpaid slots released automatically, and one-tap WhatsApp reminders.
- **Real days at the shop:** walk-ins in a few seconds, and quick blocks for emergencies that list who to notify.
- **Customers who come back:** it suggests who is due for their next visit, only if they agreed to be contacted.

| Booking page                                                          | Customer's own link                                                                                 | Business panel (dark mode)                                                                     |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| ![Choosing a day and time on a phone](docs/images/booking-mobile.png) | ![A customer's booking, with options to reschedule or cancel](docs/images/customer-link-mobile.png) | ![Home screen with today's numbers, occupancy and pending deposits](docs/images/home-dark.png) |

## Engineering highlights

- **Zero double bookings, guaranteed by Postgres.** An exclusion constraint over time ranges rejects overlaps even when two customers confirm at the same instant; there is a concurrency test for it.
- **Tenant isolation in three layers:** filtered queries, composite foreign keys and forced Row Level Security.
- **Signed customer links.** Rescheduling without an account uses an HMAC code that stores nothing; invitation and reset tokens are stored only as hashes.
- **One set of rules, two runtimes.** Availability, deposits and rebooking are pure functions shared by the API and the browser demo.
- **Accessibility as a test.** axe audits the screens (WCAG 2.2 AA) in light and dark mode, on desktop and mobile, in CI, actions are announced to screen readers, and a [manual screen reader checklist](docs/screen-reader-review.md) covers what tools cannot.

More detail in [Technical decisions](docs/architecture.md).

## The database

The full app runs on PostgreSQL (Drizzle ORM and migrations). The public demo has no backend, but the rules that matter most live in the database itself, and the CI tests them against a real Postgres 17 with a non-superuser role, so RLS applies as it would in production.

| Guarantee                                                                                                                                                 | Where                                                                                                                                      | Tested in                                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| **No double bookings.** An exclusion constraint over time ranges rejects overlaps per staff member, even when two confirm at once.                        | [`0001_constraints_and_rls.sql`](apps/api/drizzle/0001_constraints_and_rls.sql#L9-L14)                                                     | [`no-overlap.test.ts`](apps/api/src/db/no-overlap.test.ts): two simultaneous bookings, only one succeeds     |
| **Tenant isolation with Row Level Security**, forced on every business table and set per transaction.                                                     | [`0001_constraints_and_rls.sql`](apps/api/drizzle/0001_constraints_and_rls.sql#L22-L38), [`withTenant`](apps/api/src/db/client.ts#L15-L24) | [`panel.test.ts`](apps/api/src/routes/panel.test.ts#L290): another business's rows are invisible, even by id |
| **Cross-tenant references are impossible.** Composite foreign keys `(business_id, id)` tie bookings to the same business's staff, services and customers. | [`schema.ts`](apps/api/src/db/schema.ts#L215-L217)                                                                                         | [`panel.test.ts`](apps/api/src/routes/panel.test.ts#L290)                                                    |
| **Invitation links readable before joining**, through a policy keyed on the token's hash.                                                                 | [`0005_team_invitations.sql`](apps/api/drizzle/0005_team_invitations.sql#L33-L35)                                                          | [`invitations.test.ts`](apps/api/src/routes/invitations.test.ts)                                             |

More in [Technical decisions](docs/architecture.md).

## Stack

- **Monorepo** with pnpm workspaces, TypeScript everywhere.
- **`apps/web`**: React 19 + Vite + TanStack Router + TanStack Query + Tailwind v4, shadcn/ui-style components (owned code in `src/components/ui`).
- **`apps/api`**: Hono + Zod + Drizzle ORM + PostgreSQL + Better Auth.
- **`packages/shared`**: domain types, Zod schemas and pure logic (availability, time zones, rebooking suggestions) used by both the API and the frontend.

## Status

Works end to end against the real API and Postgres. Only the demo is deployed; a production deployment would still need an email provider.

| Piece                                                                    | Status                           |
| ------------------------------------------------------------------------ | -------------------------------- |
| Sign-up, login and business onboarding (`/registro`, `/entrar`, `/alta`) | ✅ with e2e against the API      |
| Public booking page (`/:slug`)                                           | ✅ real API and demo             |
| Panel: agenda, bookings, customers, rebooking, services, team, settings  | ✅ real API and demo, with roles |
| Availability, time zones and rebooking suggestions (`packages/shared`)   | ✅ with tests                    |
| Multi-tenant Postgres: exclusion constraint + RLS                        | ✅ with integration tests        |
| Team invitations (`/invitacion/:token`), deactivation, business switcher | ✅ with e2e against the API      |
| Password reset (`/recuperar`, `/nueva-clave`)                            | ✅ with e2e against the API      |
| Manual WhatsApp reminders (home, `wa.me` links)                          | ✅ real API and demo             |

## Public demo

The same code builds a backend-less demo: `vite build --mode demo` (reads `apps/web/.env.demo`). It always uses the simulated data, and screens that need an account show a notice instead. The regular build is unaffected.

- **Data:** a sample barbershop generated in the visitor's browser and stored in `localStorage`. Its dates are relative to the day it is generated, so it is regenerated each day: the agenda is always current, and a visitor's changes last for that day.
- **Publishing:** every merge to `main` publishes it automatically. Cloudflare Workers Builds runs `pnpm --filter @inti-reserve/web build:demo` and `wrangler deploy`, serving it as static assets at `inti.jaimesarmiento.dev` (see `wrangler.jsonc`), and reports the result as the "Workers Builds" check on the commit. `pnpm deploy:demo` publishes by hand if ever needed.
- **Headers:** `apps/web/public/_headers` sets a strict content security policy and caches hashed assets for a year.
- **Locally:** `pnpm --filter @inti-reserve/web exec vite --mode demo`.

## Development

Requirements: Node 22+ and pnpm (`npm i -g pnpm`).

```powershell
pnpm install      # also installs the Git hooks
pnpm dev:api      # API at http://localhost:3000 (needs the database, see below)
pnpm dev:web      # app at http://localhost:5173 (/demo works without the API)
pnpm check        # format, lint, types and tests
pnpm test:e2e     # prototype flows + accessibility (axe), no API needed
```

Branch, commit, testing and accessibility conventions: see [CONTRIBUTING.md](CONTRIBUTING.md).

### Database (for the API)

Option A: PostgreSQL installed on Windows (port 5432). Create the `inti` role (not a superuser, so RLS applies) and the database, using the `postgres` password:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -h localhost -f scripts/db-setup.sql
```

Option B: Docker (`pnpm db:up`, exposes port **5433**).

Then:

```powershell
Copy-Item apps/api/.env.example apps/api/.env   # adjust DATABASE_URL
pnpm db:migrate
pnpm --filter @inti-reserve/api db:seed
pnpm dev:api      # http://localhost:3000/api/health
```

With `DATABASE_URL` set, `pnpm --filter @inti-reserve/api test` runs the integration tests (concurrency, RLS, authentication, roles and tenant isolation). The full browser flow against the real API runs with:

```powershell
$env:E2E_API = "1"; pnpm test:e2e
```

To delete the data tests leave in your local database: `scripts/db-clean-test-data.sql`.

### Frontend: real API or demo

Every screen uses `api` (`apps/web/src/lib/api`), which delegates to `real.ts` (the API, with a cookie session) or `demo.ts` (simulated data in `localStorage`). `/demo` turns demo mode on and shows a notice; "Salir del demo" or signing in turns it off. In development Vite proxies `/api` to the backend, so the session cookie is same-origin.

### API

| Prefix              | Purpose                                                                                                              | Requires                      |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `/api/public/:slug` | Booking page: business, availability and creating a booking                                                          | Nothing                       |
| `/api/auth/*`       | Better Auth: `sign-up/email`, `sign-in/email`, `sign-out`, `get-session`, `request-password-reset`, `reset-password` | Nothing                       |
| `/api/account`      | `me`, `slug-availability` and `onboarding` (create the business)                                                     | Session                       |
| `/api/bookings`     | A customer's own booking by its signed code: view, availability, reschedule, cancel                                  | Nothing (the signed code)     |
| `/api/invitations`  | `GET /:token` (preview) and `POST /:token/accept`                                                                    | Nothing / session             |
| `/api/panel`        | Agenda, services, team and hours, invitations, time off, settings, customers                                         | Session + business membership |

> RLS does not apply to superusers. In production the API must connect with a role without `SUPERUSER` or `BYPASSRLS`.

## License

No open-source license: all rights reserved. You are welcome to read the code; please ask before reusing it.
