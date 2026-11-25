# Inti Reserve

Reservas en línea y clientes que vuelven, para barberías y salones de belleza en Perú.

> No es solo un calendario: ayuda al negocio a llenar su agenda, reducir ausencias y recuperar a los clientes a los que ya les toca volver.

## Estado

App funcional de punta a punta: un negocio se registra, configura servicios y horarios, comparte su enlace y recibe reservas reales (API + Postgres). También hay un **modo demo** en `/demo`, con un negocio de ejemplo y datos simulados en el navegador, para mostrarla sin crear cuenta.

| Pieza                                                                           | Estado                        |
| ------------------------------------------------------------------------------- | ----------------------------- |
| Registro, inicio de sesión y alta del negocio (`/registro`, `/entrar`, `/alta`) | ✅ con e2e contra la API      |
| Página pública de reservas (`/:slug`)                                           | ✅ API real y demo            |
| Panel: agenda, citas, clientes, por volver, servicios, equipo, ajustes          | ✅ API real y demo, con roles |
| Disponibilidad, zonas horarias y "volver a reservar" (`packages/shared`)        | ✅ con tests                  |
| Postgres multi-tenant: exclusion constraint + RLS                               | ✅ con tests de integración   |
| Invitar profesionales, recuperar contraseña, recordatorios por WhatsApp         | ⏳ pendiente                  |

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
pnpm dev:api      # API en http://localhost:3000 (necesita la base de datos, ver abajo)
pnpm dev:web      # app en http://localhost:5173 (/demo funciona sin API)
pnpm check        # formato, lint, tipos y tests
pnpm test:e2e     # flujos del prototipo + accesibilidad (axe), sin API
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

Con `DATABASE_URL` definido, `pnpm --filter @inti-reserve/api test` ejecuta los tests de integración (concurrencia, RLS, autenticación, roles y aislamiento entre negocios). El flujo completo en el navegador contra la API real se ejecuta con:

```powershell
$env:E2E_API = "1"; pnpm test:e2e
```

Para borrar de tu base local los datos que dejan los tests: `scripts/db-limpiar-pruebas.sql`.

### Frontend: API real o demo

Todas las pantallas usan `api` (`apps/web/src/lib/api`), que delega en `real.ts` (la API, con sesión en cookie) o en `demo.ts` (datos simulados en `localStorage`). `/demo` activa el modo demo y muestra un aviso; «Salir del demo» o iniciar sesión lo desactivan. En desarrollo, Vite reenvía `/api` al backend, así la cookie de sesión es del mismo origen.

### API

| Prefijo             | Para                                                                     | Requiere                       |
| ------------------- | ------------------------------------------------------------------------ | ------------------------------ |
| `/api/public/:slug` | Página de reservas: negocio, disponibilidad y crear reserva              | Nada                           |
| `/api/auth/*`       | Better Auth: `sign-up/email`, `sign-in/email`, `sign-out`, `get-session` | Nada                           |
| `/api/account`      | `me`, `slug-disponible` y `onboarding` (crear el negocio)                | Sesión                         |
| `/api/panel`        | Agenda, servicios, equipo y horarios, descansos, ajustes, clientes       | Sesión + pertenecer al negocio |

> RLS no aplica a superusuarios. En producción la API debe conectarse con un rol sin `SUPERUSER` ni `BYPASSRLS`.
