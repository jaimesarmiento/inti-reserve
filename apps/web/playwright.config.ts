import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;
/** The demo-only build (public portfolio demo, no backend), served apart. */
const DEMO_ONLY_PORT = 4174;
const DEMO_ONLY_SPEC = /demo-only.spec.ts/;
const CI = !!process.env.CI;

/**
 * E2E tests: full flows in a real browser and automated accessibility audits
 * with axe (WCAG 2.2 AA) on every screen.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "es-PE",
    timezoneId: "America/Lima",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      testIgnore: DEMO_ONLY_SPEC,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    { name: "mobile", testIgnore: DEMO_ONLY_SPEC, use: { ...devices["Pixel 7"] } },
    {
      name: "demo-only",
      testMatch: DEMO_ONLY_SPEC,
      use: { ...devices["Pixel 7"], baseURL: `http://127.0.0.1:${DEMO_ONLY_PORT}` },
    },
  ],
  webServer: [
    {
      // Built like the public deployment (vite build --mode demo) and served by Wrangler's local
      // Cloudflare runtime, so the tests get the same response headers (public/_headers) as the site.
      command: `pnpm --filter @inti-reserve/web exec vite build --mode demo --outDir dist-demo && pnpm exec wrangler dev --assets apps/web/dist-demo --port ${DEMO_ONLY_PORT} --ip 127.0.0.1`,
      cwd: "../..",
      url: `http://127.0.0.1:${DEMO_ONLY_PORT}`,
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
    {
      // Own port so it does not clash with `pnpm dev` (5173). Vite proxies /api to :3000.
      command: `pnpm exec vite --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
    // With E2E_API=1 the real API is started too (needs a migrated Postgres and DATABASE_URL).
    ...(process.env.E2E_API
      ? [
          {
            command: "pnpm --filter @inti-reserve/api start",
            url: "http://localhost:3000/api/health",
            reuseExistingServer: !CI,
            timeout: 60_000,
            // The API must trust the tests' origin (besides the development one).
            // Emails stay in memory so the tests can open their links.
            // Test mode, like the API's integration tests: every request comes from the same machine,
            // so the sign-in rate limit would otherwise answer 429 when the flows run quickly.
            env: {
              PORT: "3000",
              WEB_ORIGIN: `http://localhost:${PORT},http://localhost:5173`,
              MAIL_TRANSPORT: "memory",
              NODE_ENV: "test",
            },
          },
        ]
      : []),
  ],
});
