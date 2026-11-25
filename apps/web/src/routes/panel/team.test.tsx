import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithQuery } from "@/test/render";
import { TeamPage } from "./team";

/** The card of a team member: a region named after them. */
const cardOf = (name: string) => screen.findByRole("region", { name: new RegExp(`^${name}`) });

describe("TeamPage invitations", () => {
  it("creates a one-time link for a member without an account, then cancels it", async () => {
    const { user } = renderWithQuery(<TeamPage />);
    const diego = await cardOf("Diego");
    expect(within(diego).getByText("Sin acceso al panel")).toBeInTheDocument();

    await user.click(within(diego).getByRole("button", { name: "Invitar al panel" }));
    const dialog = screen.getByRole("dialog", { name: "Invitar a Diego" });
    await user.click(within(dialog).getByRole("button", { name: "Crear enlace" }));

    const link = await within(dialog).findByLabelText(/^Enlace de invitación/);
    expect((link as HTMLInputElement).value).toMatch(/\/invitacion\/[A-Za-z0-9_-]{43}$/);
    expect(within(dialog).getByRole("link", { name: /Enviar por WhatsApp/ })).toHaveAttribute(
      "href",
      expect.stringContaining("https://wa.me/?text="),
    );
    await user.click(within(dialog).getByRole("button", { name: "Listo" }));

    expect(await within(diego).findByText(/^Invitación pendiente · vence el/)).toBeInTheDocument();
    expect(within(diego).getByRole("button", { name: "Nuevo enlace" })).toBeInTheDocument();

    await user.click(within(diego).getByRole("button", { name: "Cancelar invitación" }));
    expect(await within(diego).findByText("Sin acceso al panel")).toBeInTheDocument();
  });

  it("does not offer an invitation to a member who already has an account", async () => {
    renderWithQuery(<TeamPage />);
    const carlos = await cardOf("Carlos");
    expect(within(carlos).getByText("Con acceso al panel")).toBeInTheDocument();
    expect(within(carlos).queryByRole("button", { name: "Invitar al panel" })).not.toBeInTheDocument();
    // The owner cannot be deactivated from here.
    expect(within(carlos).queryByRole("button", { name: "Desactivar" })).not.toBeInTheDocument();
  });

  it("deactivates a member after confirming, and reactivates them", async () => {
    const { user } = renderWithQuery(<TeamPage />);
    const diego = await cardOf("Diego");

    await user.click(within(diego).getByRole("button", { name: "Desactivar" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Desactivar" }));
    expect(await within(dialog).findByRole("status")).toHaveTextContent("Diego quedó desactivado.");
    await user.click(within(dialog).getByRole("button", { name: "Entendido" }));

    const inactive = await cardOf("Diego");
    expect(await within(inactive).findByText("Inactivo")).toBeInTheDocument();
    await user.click(within(inactive).getByRole("button", { name: "Reactivar" }));
    expect(await within(await cardOf("Diego")).findByRole("button", { name: "Invitar al panel" })).toBeInTheDocument();
  });
});

describe("TeamPage with the staff role", () => {
  it("hides every access action", async () => {
    const ctx = await import("@/components/panel/panel-context");
    vi.spyOn(ctx, "useCanManage").mockReturnValue(false);
    renderWithQuery(<TeamPage />);
    await cardOf("Diego");

    expect(screen.queryByRole("button", { name: "Invitar al panel" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desactivar" })).not.toBeInTheDocument();
  });
});
