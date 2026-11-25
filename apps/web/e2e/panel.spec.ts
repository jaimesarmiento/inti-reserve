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

test.describe("Panel: accessibility of every screen", () => {
  for (const scheme of ["light", "dark"] as const) {
    for (const { path, heading } of PAGES) {
      test(`${path} (${scheme} mode)`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
        // Wait for the simulated data to load before auditing.
        await expect(page.getByText("Cargando…")).toHaveCount(0);
        await expectAccessible(page, `${path} in ${scheme} mode`);
      });
    }
  }
});

test.describe("Panel: flows", () => {
  test("creates a booking from the agenda using only the keyboard", async ({ page, isMobile }) => {
    test.skip(isMobile, "The keyboard flow is tested on desktop.");
    await page.goto(`/panel/agenda?date=${TODAY}`);
    const slot = page.getByRole("button", { name: "Nueva cita con Diego, 3:00 p. m. a 8:00 p. m." });
    await slot.focus();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog", { name: "Nueva cita" });
    await expect(dialog).toBeVisible();
    // Focus lands on the first field, not on the Close button.
    await expect(dialog.getByLabel("Celular")).toBeFocused();
    await page.keyboard.type("987654300"); // Luis Quispe, an existing customer
    await expect(dialog.getByText("Cliente registrado: Luis Quispe")).toBeVisible();

    // 3:00 p.m. is preselected because it came from the range; confirm with the keyboard.
    await expect(dialog.getByRole("button", { name: "3:00 p. m." })).toHaveClass(/bg-primary/);
    await dialog.getByRole("button", { name: "Crear cita" }).focus();
    await page.keyboard.press("Enter");

    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: /Luis Quispe/ })).toBeVisible();
  });

  test("Esc closes the dialog and returns focus", async ({ page, isMobile }) => {
    test.skip(isMobile, "Tested on desktop.");
    await page.goto("/panel/agenda");
    const trigger = page.getByRole("button", { name: "Nueva cita", exact: true });
    await trigger.click();
    await expect(page.getByRole("dialog", { name: "Nueva cita" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("on mobile, settings live in the More menu", async ({ page, isMobile }) => {
    test.skip(!isMobile, "Only applies to mobile navigation.");
    await page.goto("/panel");
    await page.getByRole("button", { name: "Más" }).click();
    await page.getByRole("link", { name: "Servicios" }).click();
    await expect(page.getByRole("heading", { name: "Servicios", level: 1 })).toBeVisible();
  });
});
