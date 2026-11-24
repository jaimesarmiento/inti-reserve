import { TODAY, expect, expectAccessible, test } from "./fixtures";

const PAGES = [
  { path: "/panel", heading: "Hola, Carlos" },
  { path: "/panel/agenda", heading: "Agenda" },
  { path: "/panel/agenda?view=week", heading: "Agenda" },
  { path: "/panel/agenda?view=month", heading: "Agenda" },
  { path: "/panel/agenda?view=list", heading: "Agenda" },
  { path: "/panel/clientes", heading: "Clientes" },
  { path: "/panel/por-volver", heading: "Por volver" },
  { path: "/panel/servicios", heading: "Servicios" },
  { path: "/panel/equipo", heading: "Equipo y horarios" },
  { path: "/panel/ajustes", heading: "Ajustes" },
];

test.describe("Panel: accesibilidad de cada pantalla", () => {
  for (const scheme of ["light", "dark"] as const) {
    for (const { path, heading } of PAGES) {
      test(`${path} (${scheme === "light" ? "claro" : "oscuro"})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
        // Espera a que carguen los datos simulados antes de auditar.
        await expect(page.getByText("Cargando…")).toHaveCount(0);
        await expectAccessible(page, `${path} en modo ${scheme}`);
      });
    }
  }
});

test.describe("Panel: flujos", () => {
  test("crear una cita solo con teclado desde la agenda", async ({ page, isMobile }) => {
    test.skip(isMobile, "El flujo de teclado se prueba en escritorio.");
    await page.goto(`/panel/agenda?date=${TODAY}`);
    const slot = page.getByRole("button", { name: "Nueva cita con Diego, 3:00 p. m. a 8:00 p. m." });
    await slot.focus();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog", { name: "Nueva cita" });
    await expect(dialog).toBeVisible();
    // El foco cae en el primer campo, no en el botón Cerrar.
    await expect(dialog.getByLabel("Celular")).toBeFocused();
    await page.keyboard.type("987654300"); // Luis Quispe, cliente existente
    await expect(dialog.getByText("Cliente registrado: Luis Quispe")).toBeVisible();

    // Las 3:00 p. m. quedan elegidas por venir del tramo; se confirma con teclado.
    await expect(dialog.getByRole("button", { name: "3:00 p. m." })).toHaveClass(/bg-primary/);
    await dialog.getByRole("button", { name: "Crear cita" }).focus();
    await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: /Luis Quispe/ })).toBeVisible();
  });

  test("Esc cierra el diálogo y devuelve el foco", async ({ page, isMobile }) => {
    test.skip(isMobile, "Se prueba en escritorio.");
    await page.goto("/panel/agenda");
    const trigger = page.getByRole("button", { name: "Nueva cita", exact: true });
    await trigger.click();
    await expect(page.getByRole("dialog", { name: "Nueva cita" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("en celular, la configuración está en el menú Más", async ({ page, isMobile }) => {
    test.skip(!isMobile, "Solo aplica a la navegación de celular.");
    await page.goto("/panel");
    await page.getByRole("button", { name: "Más" }).click();
    await page.getByRole("link", { name: "Servicios" }).click();
    await expect(page.getByRole("heading", { name: "Servicios", level: 1 })).toBeVisible();
  });
});
