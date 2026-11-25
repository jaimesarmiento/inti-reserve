/**
 * Before each commit, on staged files only: Prettier formatting and ESLint
 * with auto-fix. Type checking and the full test suites run in CI on every PR.
 *
 * @type {import("lint-staged").Configuration}
 */
export default {
  "*.{ts,tsx,js}": ["eslint --fix --max-warnings=0", "prettier --write"],
  "*.{json,md,css,html,yml,yaml}": ["prettier --write"],
};
