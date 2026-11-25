import type { Page } from "@playwright/test";
import { apiTest as test, expect, expectAccessible } from "./fixtures";

/**
 * Flujo completo contra la API real (Hono + Postgres), como lo viviría un
 * negocio nuevo: registro → alta → servicio → quién lo realiza → una clienta
 * reserva en la página pública → la cita aparece en la agenda.
 *
 * Necesita la API en :3000 con Postgres migrado (E2E_API=1). En la CI corre en
 * su propio job; en local: `pnpm db:migrate` y `E2E_API=1 pnpm test:e2e`.
 */
test.skip(!process.env.E2E_API, "Necesita la API y Postgres (E2E_API=1).");
// Un solo flujo largo con estado compartido: no se reparte entre proyectos ni workers.
test.describe.configure({ mode: "serial" });

const run = Math.random().toString(36).slice(2, 8);
const email = `e2e-${run}@inti-reserve.test`;
const slug = `e2e-${run}-salon`;

async function fieldInDialog(page: Page, label: RegExp) {
  return page.getByRole("dialog").getByLabel(label);
}

test("un negocio nuevo se registra, se configura y recibe su primera reserva", async ({ page, isMobile }) => {
  test.skip(isMobile, "El flujo completo se prueba en escritorio; el celular se cubre en los tests del prototipo.");

  // 1. Sin sesión, el panel pide entrar.
  await page.goto("/panel");
  await expect(page).toHaveURL(/\/entrar\?redirect=%2Fpanel/);

  // 2. Registro.
  await page.goto("/registro");
  await page.getByLabel("Tu nombre").fill("Rosa E2E");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill("clave-e2e-segura-123");
  await page.getByRole("button", { name: "Continuar" }).click();

  // 3. Alta del negocio: la dirección se propone sola a partir del nombre.
  await expect(page.getByRole("heading", { name: "Tu negocio", level: 1 })).toBeVisible();
  await expectAccessible(page, "/alta");
  await page.getByLabel(/^Nombre del negocio/).fill(`Salón ${run}`);
  const slugInput = page.getByLabel(/^Dirección de tu página/);
  await slugInput.fill(slug);
  await expect(page.getByText("Disponible")).toBeVisible();
  await page.getByRole("button", { name: "Crear mi negocio" }).click();

  // 4. Panel vacío con la guía de primeros pasos.
  await expect(page.getByRole("heading", { name: "Hola, Rosa", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Primeros pasos" })).toBeVisible();
  await expectAccessible(page, "inicio de un negocio nuevo");

  // 5. Primer servicio.
  await page.goto("/panel/servicios");
  await page.getByRole("button", { name: "Crear mi primer servicio" }).click();
  await (await fieldInDialog(page, /^Nombre/)).fill("Corte E2E");
  await (await fieldInDialog(page, /^Duración/)).fill("45");
  await (await fieldInDialog(page, /^Precio/)).fill("30");
  await page.getByRole("dialog").getByRole("button", { name: "Crear servicio" }).click();
  await expect(page.getByRole("heading", { name: "Corte E2E" })).toBeVisible();

  // 6. La dueña realiza el servicio (el horario inicial es de lunes a sábado, 10:00–19:00).
  await page.goto("/panel/equipo");
  await page.getByRole("button", { name: "Editar datos" }).click();
  await page
    .getByRole("dialog")
    .getByRole("checkbox", { name: /Corte E2E/ })
    .check();
  await page.getByRole("dialog").getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("Corte E2E", { exact: true })).toBeVisible();

  // 7. Una clienta reserva en la página pública el primer horario libre.
  await page.goto(`/${slug}`);
  await page.getByRole("button", { name: /Corte E2E/ }).click();
  const daysWithSlots = page.getByRole("button", { name: /^\d{1,2}:\d{2}\s[ap]\.\s?m\.$/ });
  // Si hoy ya no quedan horarios, prueba los días siguientes.
  for (let i = 1; i < 8 && (await daysWithSlots.count()) === 0; i++) {
    await page.locator("section button").filter({ hasNotText: ":" }).nth(i).click();
    await page.waitForTimeout(300);
  }
  const time = (await daysWithSlots.first().textContent())!.trim();
  await daysWithSlots.first().click();
  await page.getByLabel("Nombre").fill("Clienta E2E");
  await page.getByLabel("Celular (WhatsApp)").fill("987 222 333");
  await page.getByRole("button", { name: "Confirmar reserva" }).click();
  await expect(page.getByRole("heading", { name: "¡Reserva confirmada!" })).toBeVisible();
  await expect(page.getByText(new RegExp(`^${time} \\(45 min\\)$`))).toBeVisible();

  // 8. La cita aparece en la agenda del negocio (vista Lista: próximas dos semanas).
  await page.goto("/panel/agenda?view=list");
  await expect(page.getByRole("button", { name: /Clienta E2E/ })).toBeVisible();
  await expectAccessible(page, "agenda con datos reales");
});
