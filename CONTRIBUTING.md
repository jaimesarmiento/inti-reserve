# Cómo trabajamos en Inti Reserve

## Flujo: GitHub Flow

1. `main` siempre está estable. Nadie hace push directo a `main`.
2. Cada tarea va en una rama corta creada desde `main` actualizado.
3. La rama termina en un pull request. La CI debe pasar y el dueño del repositorio revisa y fusiona.
4. Se fusiona con **squash** o **rebase** para mantener un historial lineal y legible.

### Nombres de rama

`<tipo>/<descripcion-corta-en-kebab-case>`, con el mismo tipo que tendrá el commit principal:

```
feat/login-panel
fix/horario-domingo
test/componentes-agenda
chore/actualiza-dependencias
docs/guia-despliegue
```

## Commits: Conventional Commits

```
<tipo>(<alcance>): <descripción>

<cuerpo opcional: el porqué del cambio>
```

- **Tipos:** `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `ci`, `chore`, `revert`.
- **Alcances:** `web`, `api`, `shared`, `db`, `ci`, `deps`, `repo`, `docs`. Se puede omitir si el cambio es transversal.
- **Descripción:** en español, en imperativo y sin punto final: "agrega", "corrige", "elimina".
- Un cambio incompatible se marca con `!` (`feat(api)!: …`) y se explica en el cuerpo con `BREAKING CHANGE:`.

`commitlint` valida el mensaje en el hook `commit-msg`. Un mensaje fuera de formato no se puede commitear.

## Calidad automática

| Cuándo            | Qué corre                                                                            |
| ----------------- | ------------------------------------------------------------------------------------ |
| Al commitear      | Prettier y ESLint sobre los archivos preparados (`lint-staged`), commitlint          |
| En cada PR y main | Formato, lint, tipos, tests unitarios e integración con Postgres, build, e2e con axe |
| Manual, en local  | `pnpm check` (formato, lint, tipos y tests) y `pnpm test:e2e`                        |

Los hooks se instalan solos con `pnpm install` (script `prepare`).

## Tests

- **Lógica pura** (`packages/shared`): Vitest. Toda regla de negocio nueva (disponibilidad, horarios, validaciones) lleva tests.
- **API** (`apps/api`): tests de integración contra un Postgres real, sobre todo para lo que garantiza la base de datos (exclusion constraint, RLS). Con `DATABASE_URL` definida se ejecutan; sin ella se omiten.
- **Frontend** (`apps/web`): tests de componentes con Testing Library (`src/**/*.test.tsx`), buscando elementos por rol y nombre accesible; nada de selectores por clase CSS.
- **E2E** (`apps/web/e2e`): Playwright en escritorio y celular. Los del prototipo usan el modo demo con el reloj fijado (datos deterministas, sin API); api.spec.ts recorre el flujo de un negocio nuevo contra la API y Postgres reales (E2E_API=1, job propio en la CI). Cada pantalla nueva se agrega a la revisión de axe (`expectAccessible`) en modo claro y oscuro.
- Un bug corregido viene acompañado de un test que lo habría detectado.

## Accesibilidad (objetivo: WCAG 2.2 AA)

- `eslint-plugin-jsx-a11y` en modo estricto revisa el JSX en cada commit.
- **Teclado:** todo lo que se hace con el mouse se puede hacer con teclado, y el foco siempre es visible.
- **Semántica:** `button` para acciones y `a`/`Link` para navegación; nunca `div` con `onClick`. Los encabezados no se saltan niveles. Todo campo tiene su `label`.
- **Nombres accesibles:** los botones de solo ícono llevan `aria-label`.
- **Color:** contraste AA en modo claro y oscuro, y nunca el color como única señal (los estados llevan texto).
- **Diálogos:** `<dialog>` nativo (foco atrapado, Esc para cerrar) mediante `components/ui/dialog.tsx`.

## Estilo de código

- TypeScript estricto. Nada de `any` sin justificar.
- Colores siempre con los tokens semánticos (`bg-surface`, `text-muted`, `bg-primary`…), nunca con colores crudos de marca, para que funcionen las dos paletas y el modo oscuro.
- La hora actual se lee con `useNow()`, no con `Date.now()` dentro del render.
- Comentarios en español, explicando el **porqué**, no el qué.
