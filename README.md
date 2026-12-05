# Inti Reserve

Online booking and returning customers for barbershops and beauty salons in Peru.

> Not just a calendar: it helps a business fill its agenda, reduce no-shows and win back the customers who are due for their next visit.

The product (UI, URLs, messages) is in Spanish for its Peruvian users; the code, tests and docs are in English.

## Status

Working end to end: a business signs up, sets up services and working hours, shares its link and receives real bookings (API + Postgres). There is also a **demo mode** at `/demo`, with a sample business and simulated data in the browser, to show the product without an account.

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
| Automatic WhatsApp reminders (WhatsApp Cloud API)                        | ⏳ pending                       |

## Stack

- **Monorepo** with pnpm workspaces, TypeScript everywhere.
- **`apps/web`**: React 19 + Vite + TanStack Router + TanStack Query + Tailwind v4, shadcn/ui-style components (owned code in `src/components/ui`).
- **`apps/api`**: Hono + Zod + Drizzle ORM + PostgreSQL + Better Auth.
- **`packages/shared`**: domain types, Zod schemas and pure logic (availability, time zones, rebooking suggestions) used by both the API and the frontend.

## Key technical decisions

- **Zero double bookings, guaranteed by the database.** `bookings_no_overlap` is an _exclusion constraint_ (`btree_gist` + `tstzrange`). If two customers confirm the same slot at once, the second insert fails (`23P01`) and the API answers 409. See `apps/api/drizzle/0001_constraints_and_rls.sql` and its concurrency test.
- **Authentication:** Better Auth (email and password, httpOnly cookie session, rate limiting). Better Auth only identifies the user; their business and role come from `staff.user_id`. Roles: owner and admin configure the business; a staff member sees everything and only modifies their own bookings.
- **Privacy (Peru's Law 29733):** `/privacidad` explains, in Spanish, that each business is the controller of its customers' data and Inti Reserve processes it on its behalf, what is collected and why, retention, transfers and how to exercise ARCO rights. The booking form informs before collecting and links to it; consent to reminders stays a separate, unchecked box, and its date is kept (`consentAt`). Customers can opt out or back in from their booking link (`POST /api/bookings/:code/consent`); the team records opt-outs from the customer's privacy dialog (`PATCH /api/panel/customers/:id/consent`), and owner or admin can erase a customer's personal data (`DELETE /api/panel/customers/:id`): name and phone are deleted and past visits move to the anonymous customer, never while a booking is upcoming. The policy text is a template to be reviewed by a lawyer before launch.
- **Quick block for emergencies:** the agenda's "Bloquear" button blocks the rest of today, a whole day or a few hours for a staff member (a staff member can block their own time). Those times stop being offered online, and the bookings that fell inside are listed right away, each with a WhatsApp apology that links to the customer's page (`/cita/<code>`) to pick another time. `POST /api/panel/time-off` returns those bookings (`affected`); the team page's time off form shows the same list.
- **Customer links (`/cita/<code>`):** every booking has a link where its customer can see it, reschedule it (same service and staff member, with the minimum notice; its own time counts as free) or cancel it, without an account. It appears on the confirmation screen and in the WhatsApp reminder. The code packs the business id, the booking id and an HMAC of both (`lib/booking-links.ts`, 66 base64url characters, only the exact encoding is accepted): nothing is stored, the panel can always recompute it, and the business id lets the API open the tenant transaction before reading. Routes live under `/api/bookings/:code`. The secret is `BOOKING_LINK_SECRET` (defaults to `BETTER_AUTH_SECRET`).
- **Walk-ins ("Atender ahora"):** a customer who comes in without a booking is recorded in a few seconds from the home screen or the agenda (`POST /api/panel/walk-ins`). The visit starts now, is stored as attended (`bookings.walk_in = true`, no deposit) and blocks that time, so it cannot be booked online on top of it; the dialog only offers staff members who are free for the whole service, and the exclusion constraint has the last word. Name and phone are optional: with a phone (and consent) the customer can later be invited back; without one, every such visit goes to the business's single anonymous customer (`customers.phone` is null only there, enforced by a partial unique index) and the name stays as a note. Walk-ins do not depend on working hours.
- **Risk-based deposits:** a service sets the deposit amount; the business decides who pays it when booking online (`always`, `new_or_no_show` or `never`). `new_or_no_show` asks only customers without a completed visit or with a past no-show, recognized by phone number, so regulars book without paying up front. No deposit is asked without a Yape number, and the panel can waive it for a trusted customer (the public page cannot). Each pending booking stores `deposit_due_at` (hold time, 2 hours by default, never past the start); overdue unpaid bookings are cancelled lazily right before availability or the agenda is read (`expireUnpaidDeposits`), so a fake booking cannot block a slot and no background job is needed. The rule lives in `packages/shared/src/deposits.ts`, shared by the API and the demo.
- **Manual WhatsApp reminders:** the home screen lists today's or tomorrow's upcoming bookings with a prefilled `wa.me` message (day, time, staff member, address and any pending Yape deposit). Opening it records `bookings.reminder_sent_at`, so the rest of the team does not send it twice; it can be undone, and rescheduling clears it. Only customers who agreed to reminders get the button, and a staff member only sees their own bookings. No WhatsApp account or cost is needed; the automatic version will reuse the same field.
- **Password reset:** Better Auth emails a 60-minute, single-use link; reset tokens are stored hashed (`verification.storeIdentifier: "hashed"`), the answer is the same whether or not the email exists, and a new password signs out every session. The token travels in the URL fragment (`/nueva-clave#token=…`), so it never reaches a server log or the `Referer` header, and the page removes it from the address bar. Emails go through `lib/mailer.ts`: `MAIL_TRANSPORT=console` prints them in the API logs (development) and `memory` keeps them for the tests; the real provider is added at deploy time.
- **Team invitations:** the owner or an admin generates a single-use link (7 days) for a team member without an account. Only the SHA-256 hash of the token is stored, so the plaintext link is shown once; a new link revokes the previous one. Accepting locks the invitation row (`FOR UPDATE`) and links the account to that `staff` row, so the role comes from the team member, never from the link. The link is readable before joining through a dedicated RLS policy keyed on the token hash (`withInvitationToken`). A user who belongs to several businesses picks one in the sidebar (`x-business-id` header).
- **Three-layer multi-tenancy:** API queries filter by business, composite FKs `(business_id, id)`, and Row Level Security with `app.business_id` set per transaction (`withTenant`).
- **Time zones:** instants stored as `timestamptz` (UTC); working hours in the business's local time (`America/Lima` by default, never hard-coded).
- **Price frozen at booking time:** changing a service's price does not alter past bookings.
- **Explicit consent** (Peru's Law 29733): the notifications checkbox is unchecked by default and rebooking suggestions only include customers who opted in.

## Public demo

The same code builds a backend-less demo for the portfolio: `pnpm --filter @inti-reserve/web build:demo` (`vite build --mode demo`, which reads `apps/web/.env.demo`). It always uses the simulated data; sign-in, sign-up, password recovery and invitations show a "Disponible en la versión completa" notice. The regular build, used for the pilot, is unaffected.

Publish it to Cloudflare Pages (project `inti-reserve-demo`) with `pnpm deploy:demo`; the first time, Wrangler asks you to sign in to Cloudflare. To try it locally: `pnpm --filter @inti-reserve/web exec vite --mode demo`.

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
