import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { bookingUpdateMessage } from "@/components/panel/panel-context";
import { ServicesPage } from "@/routes/panel/services";
import { renderWithQuery } from "@/test/render";
import { announce } from "./announce";

/** Text of the page-wide live region, once a message lands in it. */
const announced = (text: string | RegExp) =>
  waitFor(() => expect(document.getElementById("app-announcer")).toHaveTextContent(text));

describe("announce", () => {
  it("writes into one polite, atomic, visually hidden status region", async () => {
    announce("Cita creada.");
    await announced("Cita creada.");
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("aria-atomic", "true");
    expect(region).toHaveClass("sr-only");
    expect(document.querySelectorAll("#app-announcer")).toHaveLength(1);
  });

  it("clears the region first, so the same message is announced again", async () => {
    announce("Cambios guardados.");
    await announced("Cambios guardados.");
    announce("Cambios guardados.");
    expect(document.getElementById("app-announcer")).toBeEmptyDOMElement();
    await announced("Cambios guardados.");
  });
});

describe("bookingUpdateMessage", () => {
  it.each([
    [{ status: "cancelled" as const }, "Cita cancelada."],
    [{ status: "completed" as const }, "Cita marcada como atendida."],
    [{ status: "no_show" as const }, "Cita marcada como ausencia."],
    [{ depositPaid: true }, "Adelanto recibido: la cita quedó confirmada."],
    [{ reminded: true }, "Recordatorio marcado como enviado."],
    [{ reminded: false }, "Recordatorio marcado como no enviado."],
  ])("describes %o", (patch, message) => {
    expect(bookingUpdateMessage(patch)).toBe(message);
  });
});

describe("panel actions announce their result", () => {
  it("hiding a service says so, since the switch gives no other feedback", async () => {
    const { user } = renderWithQuery(<ServicesPage />);
    await user.click(await screen.findByRole("switch", { name: /Ocultar Corte clásico/ }));
    await announced("Corte clásico ya no se muestra en tu página de reservas.");
  });

  it("creating a service is announced after its dialog closes", async () => {
    const { user } = renderWithQuery(<ServicesPage />);
    await user.click(await screen.findByRole("button", { name: "Nuevo servicio" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^Nombre/), "Cejas con hilo");
    await user.type(within(dialog).getByLabelText(/^Precio/), "25");
    await user.click(within(dialog).getByRole("button", { name: "Crear servicio" }));
    await announced("Servicio Cejas con hilo creado.");
  });
});
