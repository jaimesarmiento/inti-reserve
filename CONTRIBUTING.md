# Contributing to Inti Reserve

## Language

- **English** for everything developers read: identifiers, file names, API endpoints, database names, test descriptions, code comments, commit messages, PR descriptions and docs.
- **Spanish** only for what end users see: UI copy, user-facing error messages and browser URLs (`/entrar`, `/registro`, `/panel/equipo`…).

## Workflow: GitHub Flow

1. `main` is always stable. Nobody pushes directly to `main`.
2. Every task lives in a short-lived branch created from an up-to-date `main`.
3. The branch ends in a pull request. CI must pass, and the repository owner reviews and merges.
4. Merge with **squash** or **rebase** to keep the history linear and readable.

### Branch names

`<type>/<short-kebab-case-description>`, using the same type as the main commit:

```
feat/team-invitations
fix/sunday-hours
test/agenda-components
chore/update-dependencies
docs/deployment-guide
```

## Commits: Conventional Commits

```
<type>(<scope>): <description>

<optional body: why the change is needed>
```

- **Types:** `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `ci`, `chore`, `revert`.
- **Scopes:** `web`, `api`, `shared`, `db`, `ci`, `deps`, `repo`, `docs`. Omit it for cross-cutting changes.
- **Description:** English, imperative mood, lowercase, no trailing period: "add", "fix", "remove".
- Mark breaking changes with `!` (`feat(api)!: …`) and explain them in the body with `BREAKING CHANGE:`.

`commitlint` validates the message in the `commit-msg` hook; a message in the wrong format cannot be committed.

## Automated quality

| When               | What runs                                                                     |
| ------------------ | ----------------------------------------------------------------------------- |
| On commit          | Prettier and ESLint on staged files (`lint-staged`), commitlint               |
| On every PR / main | Format, lint, types, unit and Postgres integration tests, build, e2e with axe |
| Locally, on demand | `pnpm check` (format, lint, types and tests) and `pnpm test:e2e`              |

Hooks install themselves with `pnpm install` (the `prepare` script).

## Tests

- **Pure logic** (`packages/shared`): Vitest. Every new business rule (availability, hours, validation) comes with tests.
- **API** (`apps/api`): integration tests against a real Postgres, especially for what the database guarantees (exclusion constraint, RLS). They run when `DATABASE_URL` is set and are skipped otherwise.
- **Frontend** (`apps/web`): component tests with Testing Library (`src/**/*.test.tsx`), querying by role and accessible name; never by CSS class.
- **E2E** (`apps/web/e2e`): Playwright on desktop and mobile. Prototype tests use demo mode with a fixed clock (deterministic data, no API); `api.spec.ts` walks a new business through the real API and Postgres (`E2E_API=1`, its own CI job). Every new screen is added to the axe audit (`expectAccessible`) in light and dark mode.
- A bug fix comes with a test that would have caught it.

## Accessibility (target: WCAG 2.2 AA)

- `eslint-plugin-jsx-a11y` in strict mode checks the JSX on every commit.
- **Keyboard:** everything doable with the mouse is doable with the keyboard, and focus is always visible.
- **Semantics:** `button` for actions and `a`/`Link` for navigation; never a `div` with `onClick`. Headings never skip levels. Every field has a `label` (use `components/ui/field.tsx`, which links hints and errors with `aria-describedby`).
- **Accessible names:** icon-only buttons have an `aria-label`.
- **Color:** AA contrast in light and dark mode, and color is never the only signal (statuses carry text).
- **Dialogs:** native `<dialog>` (focus trap, Esc to close) via `components/ui/dialog.tsx`.

## Code style

- Strict TypeScript. No unjustified `any`.
- Colors always through the semantic tokens (`bg-surface`, `text-muted`, `bg-primary`…), never raw brand colors, so both palettes and dark mode keep working.
- Read the current time with `useNow()`, never `Date.now()` during render.
- Comments explain the **why**, not the what.
