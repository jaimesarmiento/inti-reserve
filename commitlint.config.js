/**
 * Conventional Commits: `type(scope): description`.
 * English, imperative mood, lowercase, no trailing period.
 *
 *   feat(web): add a weekly agenda view
 *   fix(api): prevent bookings inside time off
 *
 * @type {import("@commitlint/types").UserConfig}
 */
export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [2, "always", ["web", "api", "shared", "db", "ci", "deps", "repo", "docs"]],
    "header-max-length": [2, "always", 100],
    "body-max-line-length": [1, "always", 100],
  },
};
