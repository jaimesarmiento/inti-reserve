import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { renderWithQuery } from "@/test/render";
import { WalkInForm } from "./walk-in-form";

/*
 * Only Date is faked: 9:30 a.m. in Lima. The demo agenda is built around
 * "today", so Carlos has a booking at 10:00 and Diego is free until 10:30.
 */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-24T14:30:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const staffRadio = (name: RegExp) => screen.findByRole("radio", { name });

describe("WalkInForm", () => {
  it("only offers staff members who are free for the whole service", async () => {
    renderWithQuery(<WalkInForm open onClose={() => {}} />);

    const carlos = await staffRadio(/Carlos/);
    expect(carlos).toBeDisabled();
    expect(carlos.closest("label")).toHaveTextContent("Tiene cita a las 10:00 a. m.");

    const diego = await staffRadio(/Diego/);
    expect(diego).toBeEnabled();
    expect(diego).toBeChecked();
    expect(diego.closest("label")).toHaveTextContent("Libre ahora");
  });

  it("records an anonymous walk-in that starts now and is already attended", async () => {
    const onClose = vi.fn();
    const { user } = renderWithQuery(<WalkInForm open onClose={onClose} />);
    await staffRadio(/Diego/);
    await user.type(screen.getByLabelText(/^Nombre/), "Señor de la gorra");
    await user.click(screen.getByRole("button", { name: "Registrar y atender" }));

    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    const today = await api.listBookings("2026-11-24", "2026-11-24");
    const walkIn = today.find((b) => b.walkIn)!;
    expect(walkIn).toMatchObject({
      staffId: "stf-diego",
      status: "completed",
      startsAt: "2026-11-24T14:30:00.000Z",
      notes: "Señor de la gorra",
    });
  });

  it("recognizes an existing customer and asks for consent only with a phone", async () => {
    const { user } = renderWithQuery(<WalkInForm open onClose={() => {}} />);
    await staffRadio(/Diego/);
    expect(screen.queryByRole("checkbox", { name: /aceptó recibir recordatorios/ })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/^Celular/), "987 654 300");
    expect(screen.getByText("Cliente registrado: Luis Quispe")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue("Luis Quispe");
    expect(screen.getByRole("checkbox", { name: /aceptó recibir recordatorios/ })).toBeChecked();
  });

  it("rejects an invalid phone without sending anything", async () => {
    const { user } = renderWithQuery(<WalkInForm open onClose={() => {}} />);
    await staffRadio(/Diego/);
    await user.type(screen.getByLabelText(/^Celular/), "123");
    await user.click(screen.getByRole("button", { name: "Registrar y atender" }));

    expect(screen.getByLabelText(/^Celular/)).toHaveAttribute("aria-invalid", "true");
    const today = await api.listBookings("2026-11-24", "2026-11-24");
    expect(today.some((b) => b.walkIn)).toBe(false);
  });

  it("a staff member only sees their own chair", async () => {
    const ctx = await import("./panel-context");
    vi.spyOn(ctx, "useRole").mockReturnValue("staff");
    vi.spyOn(ctx, "useMembership").mockReturnValue({ staffId: "stf-diego" } as ReturnType<typeof ctx.useMembership>);
    renderWithQuery(<WalkInForm open onClose={() => {}} />);

    const group = (await screen.findByRole("group", { name: "¿Quién atiende?" })) as HTMLElement;
    expect(await within(group).findAllByRole("radio")).toHaveLength(1);
    expect(within(group).getByRole("radio", { name: /Diego/ })).toBeInTheDocument();
  });
});
