# Inti Reserve

Reservas en línea y clientes que vuelven, para barberías y salones de belleza en Perú.

> No es solo un calendario: ayuda al negocio a llenar su agenda, reducir ausencias y recuperar a los clientes a los que ya les toca volver.

## Estado

Prototipo navegable + API completa. El frontend funciona hoy con **datos simulados** (localStorage) para mostrarlo en entrevistas; la API ya tiene autenticación, rutas del panel y tests de integración contra Postgres. Falta conectar el frontend a la API.

| Pieza                                                                               | Estado                           |
| ----------------------------------------------------------------------------------- | -------------------------------- |
| Página pública de reservas (`/barberia-inti`)                                       | ✅ prototipo con datos simulados |
| Panel del negocio (`/panel`): agenda, adelantos, asistencia, "por volver", clientes | ✅ prototipo con datos simulados |
| Lógica de disponibilidad y "volver a reservar" (`packages/shared`)                  | ✅ con tests                     |
| Esquema Postgres multi-tenant + exclusion constraint + RLS                          | ✅ migraciones listas            |
| API pública (negocio, disponibilidad, crear reserva)                                | ✅ con tests de integración      |
| Autenticación (Better Auth), alta de negocio, roles y rutas del panel               | ✅ con tests de integración      |
| Frontend conectado a la API (login, registro, panel)                                | ⏳ siguiente paso                |

## Stack

- **Monorepo** pnpm workspaces, TypeScript en todo.
- **`apps/web`**: React 19 + Vite + TanStack Router + TanStack Query + Tailwind v4, componentes al estilo shadcn/ui (código propio en `src/components/ui`).
- **`apps/api`**: Hono + Zod + Drizzle ORM + PostgreSQL.
- **`packages/shared`**: tipos de dominio, esquemas Zod y lógica pura (disponibilidad, zonas horarias, sugerencias de nueva visita), usada por la API y el frontend.

## Decisiones técnicas clave

- **Cero reservas dobles, garantizado por la base de datos.** `bookings_no_overlap` es una _exclusion constraint_ (`btree_gist` + `tstzrange`). Si dos clientes confirman el mismo horario a la vez, la segunda inserción falla (`23P01`) y la API responde 409. Ver `apps/api/drizzle/0001_constraints_and_rls.sql` y su test de concurrencia.
- **Autenticación:** Better Auth (correo y contraseña, sesión en cookie httpOnly, límite de intentos). Better Auth solo identifica al usuario; su negocio y rol salen de `staff.user_id`. Roles: dueño y administrador configuran el negocio; un profesional ve todo y solo modifica sus propias citas.
- **Multi-tenancy en tres capas:** filtros por negocio en la API, FK compuestas `(business_id, id)` y Row Level Security con `app.business_id` fijado por transacción (`withTenant`).
- **Zonas horarias:** instantes en `timestamptz` (UTC); horarios laborales en hora local del negocio (`America/Lima` por defecto, sin fijarla en el código).
- **Precio congelado en la reserva:** cambiar el precio de un servicio no altera citas pasadas.
- **Consentimiento explícito** (Ley 29733): la casilla de avisos viene desmarcada y solo se sugieren nuevas visitas a quienes aceptaron.

## Desarrollo

Requisitos: Node 22+ y pnpm (`npm i -g pnpm`).

```powershell
pnpm install      # también instala los hooks de Git
pnpm dev:web      # prototipo en http://localhost:5173
pnpm check        # formato, lint, tipos y tests
pnpm test:e2e     # flujos completos + accesibilidad (axe) en Chromium
```

Convenciones de ramas, commits, tests y accesibilidad: ver [CONTRIBUTING.md](CONTRIBUTING.md).

### Base de datos (para la API)

Opción A: PostgreSQL instalado en Windows (puerto 5432). Crea el rol `inti` (sin superusuario, para que RLS aplique) y la base, con la contraseña de `postgres`:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -h localhost -f scripts/db-setup.sql
```

Opción B: Docker (`pnpm db:up`, expone el puerto **5433**).

Luego:

```powershell
Copy-Item apps/api/.env.example apps/api/.env   # ajusta DATABASE_URL
pnpm db:migrate
pnpm --filter @inti-reserve/api db:seed
pnpm dev:api      # http://localhost:3000/api/health
```

Con `DATABASE_URL` definido, `pnpm --filter @inti-reserve/api test` ejecuta los tests de integración (concurrencia, RLS, autenticación, roles y aislamiento entre negocios).

### API

| Prefijo             | Para                                                                     | Requiere                       |
| ------------------- | ------------------------------------------------------------------------ | ------------------------------ |
| `/api/public/:slug` | Página de reservas: negocio, disponibilidad y crear reserva              | Nada                           |
| `/api/auth/*`       | Better Auth: `sign-up/email`, `sign-in/email`, `sign-out`, `get-session` | Nada                           |
| `/api/account`      | `me`, `slug-disponible` y `onboarding` (crear el negocio)                | Sesión                         |
| `/api/panel`        | Agenda, servicios, equipo y horarios, descansos, ajustes, clientes       | Sesión + pertenecer al negocio |

> RLS no aplica a superusuarios. En producción la API debe conectarse con un rol sin `SUPERUSER` ni `BYPASSRLS`.
