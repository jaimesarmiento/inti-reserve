import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { renderWithQuery } from "@/test/render";
import { CustomersPage } from "./customers";

afterEach(() => vi.restoreAllMocks());

const openPrivacy = async (user: ReturnType<typeof renderWithQuery>["user"], name: string) => {
  // The table (desktop) and the cards (mobile) both render the button in jsdom.
  const [button] = await screen.findAllByRole("button", { name: `Privacidad de ${name}` });
  await user.click(button!);
  return screen.getByRole("dialog", { name: `Privacidad de ${name}` });
};

describe("CustomersPage privacy", () => {
  it("records that a customer asked to stop receiving messages", async () => {
    const { user } = renderWithQuery(<CustomersPage />);
    const dialog = await openPrivacy(user, "Luis Quispe");

    const toggle = within(dialog).getByRole("switch", { name: "Luis Quispe recibe recordatorios y avisos" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    await user.click(toggle);

    expect(await within(dialog).findByText(/No ha dado su permiso/)).toBeInTheDocument();
    const luis = (await api.listCustomers()).find((c) => c.name === "Luis Quispe")!;
    expect(luis.marketingConsent).toBe(false);
  });

  it("erases a customer's data after confirming, keeping their visits", async () => {
    const { user } = renderWithQuery(<CustomersPage />);
    const before = (await api.listCustomers()).find((c) => c.name === "Luis Quispe")!;
    const dialog = await openPrivacy(user, "Luis Quispe");

    await user.click(within(dialog).getByRole("button", { name: "Borrar datos" }));
    await user.click(within(dialog).getByRole("button", { name: "Sí, borrar los datos de Luis Quispe" }));

    expect(await screen.findByText("Se borraron los datos personales de Luis Quispe.")).toBeInTheDocument();
    const after = await api.listCustomers();
    expect(after.some((c) => c.name === "Luis Quispe")).toBe(false);
    expect(after.find((c) => c.name === "Cliente de paso")!.visits).toBeGreaterThanOrEqual(before.visits);
  });

  it("does not erase a customer with an upcoming booking", async () => {
    const { user } = renderWithQuery(<CustomersPage />);
    const dialog = await openPrivacy(user, "Miguel Rojas");

    await user.click(within(dialog).getByRole("button", { name: "Borrar datos" }));
    await user.click(within(dialog).getByRole("button", { name: "Sí, borrar los datos de Miguel Rojas" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Tiene una cita próxima");
  });

  it("a staff member can record consent but not erase data", async () => {
    const ctx = await import("@/components/panel/panel-context");
    vi.spyOn(ctx, "useCanManage").mockReturnValue(false);
    const { user } = renderWithQuery(<CustomersPage />);
    const dialog = await openPrivacy(user, "Luis Quispe");

    expect(within(dialog).getByRole("switch")).toBeEnabled();
    expect(within(dialog).queryByRole("button", { name: "Borrar datos" })).not.toBeInTheDocument();
  });
});
