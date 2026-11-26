import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { api } from "@/lib/api";
import { renderWithQuery } from "@/test/render";
import { SettingsPage } from "./settings";

describe("SettingsPage deposits", () => {
  it("saves who pays the deposit and how long they have to send it", async () => {
    const { user } = renderWithQuery(<SettingsPage />);
    const recommended = await screen.findByRole("radio", { name: /Solo a clientes nuevos o con ausencias/ });
    expect(recommended).toBeChecked();
    // Each option explains what it does.
    expect(recommended).toHaveAccessibleDescription("Tus clientes de siempre reservan sin pagar nada antes.");

    await user.click(screen.getByRole("radio", { name: "A todos" }));
    await user.selectOptions(screen.getByLabelText("Tiempo para enviar el adelanto"), "1 hora");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText("Cambios guardados")).toBeInTheDocument();

    const { business } = await api.getDashboard();
    expect(business).toMatchObject({ depositPolicy: "always", depositHoldMin: 60 });
  });

  it("warns that without a Yape number no deposit is asked", async () => {
    const { user } = renderWithQuery(<SettingsPage />);
    const yape = await screen.findByLabelText(/^Número de Yape/);
    expect(screen.queryByText(/sin él no se pide adelanto a nadie/)).not.toBeInTheDocument();

    await user.clear(yape);
    expect(screen.getByText(/sin él no se pide adelanto a nadie/)).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "A nadie" }));
    expect(screen.queryByText(/sin él no se pide adelanto a nadie/)).not.toBeInTheDocument();
  });
});
