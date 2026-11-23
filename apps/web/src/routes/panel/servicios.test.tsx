import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithQuery } from "@/test/render";
import { ServiciosPage } from "./servicios";

describe("ServiciosPage", () => {
  it("valida el formulario y agrega el servicio nuevo", async () => {
    const { user } = renderWithQuery(<ServiciosPage />);
    await screen.findByRole("heading", { name: "Corte clásico" });

    await user.click(screen.getByRole("button", { name: "Nuevo servicio" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^Nombre/), "Cejas con hilo");
    await user.type(within(dialog).getByLabelText(/^Precio/), "25");
    await user.type(within(dialog).getByLabelText(/^Adelanto/), "40");
    await user.click(within(dialog).getByRole("button", { name: "Crear servicio" }));

    // El adelanto no puede superar el precio: el formulario no se envía.
    expect(within(dialog).getByText("El adelanto no puede superar el precio")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Adelanto/)).toHaveAttribute("aria-invalid", "true");

    await user.clear(within(dialog).getByLabelText(/^Adelanto/));
    await user.click(within(dialog).getByRole("button", { name: "Crear servicio" }));

    expect(await screen.findByRole("heading", { name: "Cejas con hilo" })).toBeInTheDocument();
  });

  it("ocultar un servicio cambia su interruptor", async () => {
    const { user } = renderWithQuery(<ServiciosPage />);
    const sw = await screen.findByRole("switch", { name: "Ocultar Corte clásico de la página de reservas" });
    await user.click(sw);
    expect(
      await screen.findByRole("switch", { name: "Mostrar Corte clásico en la página de reservas" }),
    ).toHaveAttribute("aria-checked", "false");
  });
});
