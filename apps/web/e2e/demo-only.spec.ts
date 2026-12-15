import { expect, test, type Page } from "@playwright/test";
import { expectAccessible } from "./fixtures";

/**
 * The public demo build (vite build --mode demo): no backend behind it, no
 * fixed clock and no localStorage setup. Everything must work with the
 * simulated data only.
 */
/** Content Security Policy violations the browser reports while a test runs. */
const violations = new WeakMap<Page, string[]>();

test.describe("Demo-only build", () => {
  test.beforeEach(async ({ page }) => {
    // Nothing may reach an API: there is none in this deployment.
    await page.route("**/api/**", (route) => route.abort());
    const found: string[] = [];
    violations.set(page, found);
    page.on("console", (m) => {
      if (m.type() === "error" && /Content Security Policy/i.test(m.text())) found.push(m.text());
    });
  });

  // The policy must never block the app itself.
  test.afterEach(async ({ page }) => {
    expect(violations.get(page)).toEqual([]);
  });

  test("sends security headers, and caches hashed assets for a year", async ({ page, request }) => {
    const response = await page.goto("/panel/agenda");
    const headers = response!.headers();
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["cache-control"]).not.toContain("immutable");

    const script = await page.locator("script[src^='/assets/']").first().getAttribute("src");
    const asset = await request.get(script!);
    expect(asset.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  test("link previews get a title, a description and an image", async ({ page, request }) => {
    await page.goto("/");
    const meta = (property: string) => page.locator(`meta[property="${property}"]`).getAttribute("content");
    expect(await meta("og:title")).toContain("Inti Reserve");
    expect(await meta("og:description")).toBeTruthy();
    const image = await meta("og:image");
    expect(image).toBe("https://inti.jaimesarmiento.dev/og-image.png");
    const file = await request.get(new URL(image!).pathname);
    expect(file.headers()["content-type"]).toBe("image/png");
  });

  test("the home offers the panel and the booking page, not accounts", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Entrar" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Crear mi negocio" })).toHaveCount(0);
    await page.getByRole("link", { name: "Ver el panel del negocio" }).click();
    await expect(page.getByRole("heading", { name: "Hola, Carlos", level: 1 })).toBeVisible();
    await expect(page.getByRole("note").filter({ hasText: "negocio de ejemplo" })).toBeVisible();
    await expectAccessible(page, "demo-only panel");
  });

  test("the public booking page works when opened directly", async ({ page }) => {
    await page.goto("/barberia-inti");
    await expect(page.getByRole("heading", { name: "Barbería Inti", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: /Corte clásico/ }).click();
    await page.getByRole("button", { name: /Diego/ }).click();
    // Real clock: the shop may be closed today (Sunday, late at night), so look for the next open day.
    const slots = page.getByRole("button", { name: /^\d{1,2}:\d{2}\s[ap]\.\s?m\.$/ });
    const closed = page.getByText("No hay horarios libres este día.");
    const days = page.locator("section button").filter({ hasNotText: ":" });
    for (let day = 1; day < 7; day++) {
      await expect(slots.first().or(closed)).toBeVisible();
      if (!(await closed.isVisible())) break;
      await days.nth(day).click();
      await expect(page.getByText("Buscando horarios…")).toHaveCount(0);
    }
    await slots.first().click();
    await page.getByLabel("Nombre").fill("Visita Portafolio");
    await page.getByLabel("Celular (WhatsApp)").fill("987 111 000");
    await page.getByRole("button", { name: "Confirmar reserva" }).click();
    await expect(page.getByRole("heading", { name: /¡Reserva confirmada!|¡Casi listo!/ })).toBeVisible();
  });

  for (const path of ["/entrar", "/registro", "/recuperar", "/alta", "/invitacion/abc"]) {
    test(`${path} explains it needs the full version`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "Disponible en la versión completa", level: 1 })).toBeVisible();
      await expect(page.getByRole("link", { name: "Ver el panel de ejemplo" })).toHaveAttribute("href", "/panel");
    });
  }

  test("the privacy policy says it is a sample", async ({ page }) => {
    await page.goto("/privacidad");
    await expect(page.getByRole("note")).toContainText("Este es un texto de ejemplo.");
    await expectAccessible(page, "demo-only privacy policy");
  });

  test("WhatsApp links are not addressed to anyone", async ({ page }) => {
    // The sample phone numbers may belong to real people.
    await page.goto("/cita/demo-bkg-20");
    const link = page.getByRole("link", { name: "Escribir al negocio por WhatsApp" });
    await expect(link).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
  });

  test("the notice page is accessible", async ({ page }) => {
    await page.goto("/registro");
    await expect(page.getByRole("heading", { name: "Disponible en la versión completa" })).toBeVisible();
    await expectAccessible(page, "demo-only notice");
  });
});
