import { useQuery } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import { addDays, localDateOf } from "@inti-reserve/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { renderWithQuery } from "@/test/render";
import { RemindersCard } from "./reminders-card";

const TODAY = localDateOf(Date.now(), "America/Lima");

/** Loads the demo data like the home page does, so mutations refresh the card. */
function Harness() {
  const { data: state } = useQuery({ queryKey: ["dashboard"], queryFn: api.getDashboard });
  const { data: bookings } = useQuery({
    queryKey: ["bookings"],
    queryFn: () => api.listBookings(addDays(TODAY, -1), addDays(TODAY, 2)),
  });
  if (!state || !bookings) return null;
  return <RemindersCard state={state} bookings={bookings} today={TODAY} />;
}

// jsdom cannot open WhatsApp: keep the link clicks from navigating.
const preventNavigation = (e: MouseEvent) => e.preventDefault();
beforeEach(() => document.addEventListener("click", preventNavigation));
afterEach(() => {
  document.removeEventListener("click", preventNavigation);
  vi.restoreAllMocks();
});

describe("RemindersCard", () => {
  it("lists tomorrow's bookings and only offers reminders to customers who agreed", async () => {
    renderWithQuery(<Harness />);
    const card = await screen.findByRole("region", { name: "Recordatorios por WhatsApp" });

    const links = await within(card).findAllByRole("link", { name: /^Recordar a .+ por WhatsApp/ });
    expect(links).toHaveLength(2);
    expect(within(card).getByText("No aceptó recordatorios")).toBeInTheDocument();
    expect(within(card).getByText("0 de 2 enviados")).toBeInTheDocument();

    const href = new URL(links[0]!.getAttribute("href")!);
    expect(href.origin).toBe("https://wa.me");
    expect(href.searchParams.get("text")).toMatch(/^¡Hola \S+! Te recordamos tu cita de .+ mañana \S+ \d+ de /);
  });

  it("marks a booking as reminded when WhatsApp is opened, and can undo it", async () => {
    const { user } = renderWithQuery(<Harness />);
    const card = await screen.findByRole("region", { name: "Recordatorios por WhatsApp" });
    const [first] = await within(card).findAllByRole("link", { name: /^Recordar a .+ por WhatsApp/ });
    const name = /^Recordar a (.+) por WhatsApp/.exec(first!.getAttribute("aria-label")!)![1]!;

    await user.click(first!);
    expect(await within(card).findByText(/^Recordado · /)).toBeInTheDocument();
    expect(within(card).getByText("1 de 2 enviados")).toBeInTheDocument();

    await user.click(within(card).getByRole("button", { name: `Marcar a ${name} como no recordado` }));
    expect(await within(card).findByText("0 de 2 enviados")).toBeInTheDocument();
    expect(within(card).getAllByRole("link", { name: /^Recordar a/ })).toHaveLength(2);
  });

  it("announces when every reminder is sent", async () => {
    const { user } = renderWithQuery(<Harness />);
    const card = await screen.findByRole("region", { name: "Recordatorios por WhatsApp" });
    for (const link of await within(card).findAllByRole("link", { name: /^Recordar a/ })) {
      await user.click(link);
    }
    // Waiting for the text also lets every mutation finish before the next test.
    await waitFor(() =>
      expect(within(card).getByRole("status")).toHaveTextContent("Todos los recordatorios de mañana están enviados."),
    );
  });

  it("a staff member only sees their own bookings", async () => {
    const ctx = await import("./panel-context");
    vi.spyOn(ctx, "useRole").mockReturnValue("staff");
    vi.spyOn(ctx, "useMembership").mockReturnValue({ staffId: "stf-diego" } as ReturnType<typeof ctx.useMembership>);
    renderWithQuery(<Harness />);
    const card = await screen.findByRole("region", { name: "Recordatorios por WhatsApp" });

    // Tomorrow Diego has a single booking, with a customer who agreed.
    expect(await within(card).findAllByRole("link", { name: /^Recordar a/ })).toHaveLength(1);
    expect(within(card).queryByText("No aceptó recordatorios")).not.toBeInTheDocument();
  });
});
