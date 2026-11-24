import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "./dialog";

describe("Dialog", () => {
  it("no renderiza el contenido cuando está cerrado", () => {
    render(
      <Dialog open={false} onClose={() => {}} title="Nueva cita">
        <p>Contenido</p>
      </Dialog>,
    );
    expect(screen.queryByText("Contenido")).not.toBeInTheDocument();
  });

  it("muestra título y descripción, y enfoca el campo marcado con data-autofocus", () => {
    render(
      <Dialog open onClose={() => {}} title="Nueva cita" description="Para reservas por teléfono">
        <input aria-label="Celular" data-autofocus />
      </Dialog>,
    );
    expect(screen.getByRole("heading", { name: "Nueva cita" })).toBeInTheDocument();
    expect(screen.getByText("Para reservas por teléfono")).toBeInTheDocument();
    expect(screen.getByLabelText("Celular")).toHaveFocus();
  });

  it("el botón Cerrar avisa al padre", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Detalle">
        <p>…</p>
      </Dialog>,
    );
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
