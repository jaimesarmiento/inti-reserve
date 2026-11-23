/**
 * Antes de cada commit, solo sobre los archivos preparados (staged):
 * formato con Prettier y ESLint con corrección automática.
 * El chequeo de tipos y los tests completos corren en la CI de cada PR.
 *
 * @type {import("lint-staged").Configuration}
 */
export default {
  "*.{ts,tsx,js}": ["eslint --fix --max-warnings=0", "prettier --write"],
  "*.{json,md,css,html,yml,yaml}": ["prettier --write"],
};
