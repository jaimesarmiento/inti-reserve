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
    // Screen readers hear the result even though the dialog is gone.
    await expect(page.locator("#app-announcer")).toHaveText(
      /^Cita creada para Luis Quispe, el martes, 24 de noviembre a las 3:00 p\. m\.$/,
    );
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

test.describe("Home: WhatsApp reminders", () => {
  test("opens WhatsApp with the message and marks the booking as reminded", async ({ page, context }) => {
    // Never reach the real WhatsApp from the tests.
    await context.route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "WhatsApp" }));
    await page.goto("/panel");
    const card = page.getByRole("region", { name: "Recordatorios por WhatsApp" });
    await expect(card.getByText("0 de 2 enviados")).toBeVisible();
    await expectAccessible(page, "home with reminders");

    const link = card.getByRole("link", { name: /^Recordar a .+ por WhatsApp/ }).first();
    const popupPromise = page.waitForEvent("popup");
    await link.click();
    const popup = await popupPromise;
    const url = new URL(popup.url());
    expect(url.host).toBe("wa.me");
    expect(url.searchParams.get("text")).toContain("Te recordamos tu cita");
    // It carries the customer's own link to reschedule or cancel.
    expect(url.searchParams.get("text")).toMatch(/cámbiala o cancélala aquí: http:\/\/localhost:\d+\/cita\/demo-bkg-/);
    await popup.close();

    await expect(card.getByText("1 de 2 enviados")).toBeVisible();
    await expect(card.getByText(/^Recordado · /)).toBeVisible();

    // "Hoy" shows the rest of today's bookings.
    await card.getByRole("tab", { name: "Hoy" }).click();
    await expect(card.getByRole("tab", { name: "Hoy" })).toHaveAttribute("aria-selected", "true");
  });
});

test.describe("Walk-ins: Atender ahora", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`registers a customer without a booking from the home screen (${scheme} mode)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/panel");
      await page.getByRole("button", { name: "Atender ahora" }).click();

      const dialog = page.getByRole("dialog", { name: "Atender ahora" });
      await expect(dialog.getByRole("radio", { name: /Carlos/ })).toBeChecked();
      await expectAccessible(page, `walk-in dialog in ${scheme} mode`);

      await dialog.getByLabel(/^Nombre/).fill("Señor de la gorra");
      await dialog.getByRole("button", { name: "Registrar y atender" }).click();
      await expect(dialog).toBeHidden();

      // It shows up among today's bookings, as the anonymous walk-in customer.
      await page.getByRole("button", { name: /Cliente de paso/ }).click();
      await expect(page.getByText("Llegó sin cita")).toBeVisible();
    });
  }
});

test.describe("Agenda: quick block for an emergency", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`blocks the rest of today and offers to notify each customer (${scheme} mode)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/panel/agenda");
      await page.getByRole("button", { name: "Bloquear" }).click();

      const dialog = page.getByRole("dialog", { name: "Bloquear horario" });
      await expect(dialog.getByRole("tab", { name: "Resto de hoy" })).toHaveAttribute("aria-selected", "true");
      await expectAccessible(page, `block dialog in ${scheme} mode`);

      await dialog.getByRole("button", { name: "Bloquear" }).click();
      await expect(dialog.getByRole("status")).toContainText("quedaron dentro del horario");
      const notify = dialog.getByRole("link", { name: /^Avisar a .+ por WhatsApp$/ }).first();
      await expect(notify).toHaveAttribute("href", /^https:\/\/wa\.me\/51\d+\?text=.*cita%2Fdemo-bkg-/);
      await expectAccessible(page, `affected bookings in ${scheme} mode`);

      await dialog.getByRole("button", { name: "Listo" }).click();
      await expect(dialog).toBeHidden();
    });
  }
});
