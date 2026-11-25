import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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

describe("ServiciosPage con rol profesional", () => {
  it("muestra los servicios en solo lectura", async () => {
    const ctx = await import("@/components/panel/panel-context");
    vi.spyOn(ctx, "useCanManage").mockReturnValue(false);
    renderWithQuery(<ServiciosPage />);
    await screen.findByRole("heading", { name: "Corte clásico" });

    expect(screen.getByText(/Solo el dueño o un administrador/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nuevo servicio" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar Corte clásico" })).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /Corte clásico/ })).toBeDisabled();
  });
});
