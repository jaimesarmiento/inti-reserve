import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { renderWithQuery } from "@/test/render";
import { BlockTimeForm } from "./block-time-form";

/*
 * Only Date is faked: 9:30 a.m. in Lima. In the demo, Carlos still has two
 * active bookings today (11:00 and 17:00) and Diego one tomorrow at 12:00.
 */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-24T14:30:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("BlockTimeForm", () => {
  it("blocks the rest of today and lists each affected customer with a WhatsApp apology", async () => {
    const { user } = renderWithQuery(<BlockTimeForm intent={{}} onClose={() => {}} />);
    expect(await screen.findByLabelText(/^Profesional/)).toHaveDisplayValue("Carlos");
    expect(screen.getByRole("tab", { name: "Resto de hoy" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(/Desde ahora \(9:30 a\. m\.\) hasta el final del día/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Bloquear" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Estas 2 citas quedaron dentro del horario");
    const links = screen.getAllByRole("link", { name: /^Avisar a .+ por WhatsApp$/ });
    expect(links).toHaveLength(2);
    const text = new URL(links[0]!.getAttribute("href")!).searchParams.get("text")!;
    expect(text).toContain("Lo sentimos: tuvimos un imprevisto");
    expect(text).toMatch(/Elige otro horario aquí: http:\/\/localhost(:\d+)?\/cita\/demo-bkg-/);

    // The block is saved: those times are no longer offered.
    const { timeOff } = await api.getDashboard();
    expect(timeOff.some((t) => t.staffId === "stf-carlos" && t.startsAt === "2026-11-24T14:30:00.000Z")).toBe(true);
  });

  it("blocks a whole day for another staff member", async () => {
    const { user } = renderWithQuery(
      <BlockTimeForm intent={{ staffId: "stf-diego", date: "2026-11-25" }} onClose={() => {}} />,
    );
    expect(await screen.findByLabelText(/^Profesional/)).toHaveDisplayValue("Diego");
    // A day other than today starts on "Todo el día".
    expect(screen.getByRole("tab", { name: "Todo el día" })).toHaveAttribute("aria-selected", "true");

    await user.click(screen.getByRole("button", { name: "Bloquear" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Esta cita quedó dentro del horario");
  });

  it("says so when nobody had a booking in those hours", async () => {
    const onClose = vi.fn();
    const { user } = renderWithQuery(<BlockTimeForm intent={{}} onClose={onClose} />);
    await screen.findByLabelText(/^Profesional/);
    await user.click(screen.getByRole("tab", { name: "Unas horas" }));
    // Switching the option does not submit the form.
    expect(screen.getByRole("button", { name: "Bloquear" })).toBeEnabled();
    await user.clear(screen.getByLabelText(/^Desde/));
    await user.type(screen.getByLabelText(/^Desde/), "13:00");
    await user.clear(screen.getByLabelText(/^Hasta/));
    await user.type(screen.getByLabelText(/^Hasta/), "14:00");
    await user.click(screen.getByRole("button", { name: "Bloquear" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Listo: nadie tenía cita en ese horario.");
    await user.click(screen.getByRole("button", { name: "Entendido" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("a staff member only blocks their own time", async () => {
    const ctx = await import("./panel-context");
    vi.spyOn(ctx, "useRole").mockReturnValue("staff");
    vi.spyOn(ctx, "useMembership").mockReturnValue({ staffId: "stf-diego" } as ReturnType<typeof ctx.useMembership>);
    renderWithQuery(<BlockTimeForm intent={{}} onClose={() => {}} />);

    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Diego")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Profesional/)).not.toBeInTheDocument();
  });
});
