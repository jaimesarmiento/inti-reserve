import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithQuery } from "@/test/render";
import { ServicesPage } from "./services";

describe("ServicesPage", () => {
  it("validates the form and adds the new service", async () => {
    const { user } = renderWithQuery(<ServicesPage />);
    await screen.findByRole("heading", { name: "Corte clásico" });

    await user.click(screen.getByRole("button", { name: "Nuevo servicio" }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/^Nombre/), "Cejas con hilo");
    await user.type(within(dialog).getByLabelText(/^Precio/), "25");
    await user.type(within(dialog).getByLabelText(/^Adelanto/), "40");
    await user.click(within(dialog).getByRole("button", { name: "Crear servicio" }));

    // The deposit cannot exceed the price: the form is not submitted.
    expect(within(dialog).getByText("El adelanto no puede superar el precio")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Adelanto/)).toHaveAttribute("aria-invalid", "true");

    await user.clear(within(dialog).getByLabelText(/^Adelanto/));
    await user.click(within(dialog).getByRole("button", { name: "Crear servicio" }));

    expect(await screen.findByRole("heading", { name: "Cejas con hilo" })).toBeInTheDocument();
  });

  it("hiding a service flips its switch", async () => {
    const { user } = renderWithQuery(<ServicesPage />);
    const sw = await screen.findByRole("switch", { name: "Ocultar Corte clásico de la página de reservas" });
    await user.click(sw);
    expect(
      await screen.findByRole("switch", { name: "Mostrar Corte clásico en la página de reservas" }),
    ).toHaveAttribute("aria-checked", "false");
  });
});

describe("ServicesPage with the staff role", () => {
  it("shows services read-only", async () => {
    const ctx = await import("@/components/panel/panel-context");
    vi.spyOn(ctx, "useCanManage").mockReturnValue(false);
    renderWithQuery(<ServicesPage />);
    await screen.findByRole("heading", { name: "Corte clásico" });

    expect(screen.getByText(/Solo el dueño o un administrador/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nuevo servicio" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar Corte clásico" })).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /Corte clásico/ })).toBeDisabled();
  });
});
