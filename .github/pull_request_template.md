## What changes

<!-- 2–4 line summary: which problem it solves and how. -->

## How it was tested

<!-- Tests added or run, and what was checked by hand in the browser. -->

## Screenshots

<!-- If the UI changes: before / after, on mobile and desktop. -->

## Checklist

- [ ] Commits follow Conventional Commits (`type(scope): description`), in English.
- [ ] `pnpm check` and `pnpm test:e2e` pass locally.
- [ ] Any new screen is included in the axe audit in `e2e/panel.spec.ts`.
- [ ] New logic or the fixed bug has tests.
- [ ] **Accessibility:** usable with the keyboard only, visible focus, every control has an accessible name, and contrast is sufficient in light and dark mode.
- [ ] **Semantic HTML:** headings in order, `button` for actions and `a` for navigation, forms with `label`.
- [ ] Works on mobile (375 px) and desktop.
- [ ] No real personal data in code, tests or screenshots.

## Pending or out of scope

<!-- What is left for another PR. -->
