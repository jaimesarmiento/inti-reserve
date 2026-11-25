import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;
const CI = !!process.env.CI;

/**
 * Tests e2e del prototipo: flujos completos en un navegador real y revisión
 * automática de accesibilidad con axe (WCAG 2.2 AA) en cada pantalla.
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
    { name: "escritorio", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "celular", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      // Puerto propio para no chocar con `pnpm dev` (5173). Vite reenvía /api a :3000.
      command: `pnpm exec vite --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
    // Con E2E_API=1 también se levanta la API real (necesita Postgres migrado y DATABASE_URL).
    ...(process.env.E2E_API
      ? [
          {
            command: "pnpm --filter @inti-reserve/api start",
            url: "http://localhost:3000/api/health",
            reuseExistingServer: !CI,
            timeout: 60_000,
            // La API debe confiar en el origen de los tests (además del de desarrollo).
            env: { PORT: "3000", WEB_ORIGIN: `http://localhost:${PORT},http://localhost:5173` },
          },
        ]
      : []),
  ],
});
