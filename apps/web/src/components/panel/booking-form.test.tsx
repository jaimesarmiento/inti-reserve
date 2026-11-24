import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithQuery } from "@/test/render";
import { BookingForm } from "./booking-form";

describe("BookingForm (nueva cita)", () => {
  it("reconoce a un cliente existente al escribir su celular", async () => {
    const { user } = renderWithQuery(<BookingForm intent={{ kind: "new" }} onClose={() => {}} />);
    const phone = await screen.findByLabelText(/^Celular/);
    await user.type(phone, "987 654 300");

    expect(screen.getByText("Cliente registrado: Luis Quispe")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue("Luis Quispe");
    // Su permiso de avisos se carga del registro, no se asume.
    expect(screen.getByRole("checkbox", { name: /aceptó recibir recordatorios/ })).toBeChecked();
  });

  it("no crea la cita sin un horario elegido", async () => {
    const { user } = renderWithQuery(<BookingForm intent={{ kind: "new" }} onClose={() => {}} />);
    await user.type(await screen.findByLabelText(/^Celular/), "987111222");
    await user.type(screen.getByLabelText(/^Nombre/), "Cliente Nuevo");
    await user.click(screen.getByRole("button", { name: "Crear cita" }));
    expect(screen.getByText("Elige un horario disponible.")).toBeInTheDocument();
  });
});
