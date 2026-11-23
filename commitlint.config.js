/**
 * Conventional Commits: `tipo(alcance): descripción`.
 * Tipos en inglés (estándar); descripción en español, en imperativo y sin punto final.
 *
 *   feat(web): agrega vista semanal de la agenda
 *   fix(api): evita reservas dentro de un descanso
 *
 * @type {import("@commitlint/types").UserConfig}
 */
export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [2, "always", ["web", "api", "shared", "db", "ci", "deps", "repo", "docs"]],
    // La descripción va en español: no forzamos minúsculas/mayúsculas del estilo inglés.
    "subject-case": [0],
    "header-max-length": [2, "always", 100],
    "body-max-line-length": [1, "always", 100],
  },
};
