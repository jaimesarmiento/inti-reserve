import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { zonedToUtc, type Booking, type Service, type StaffMember } from "@inti-reserve/shared";
import type { CustomerSummary } from "@/lib/api";
import { describe, expect, it, vi } from "vitest";
import { TimeGrid, visibleHours, type GridColumn } from "./time-grid";

const TZ = "America/Lima";
const DATE = "2026-11-24"; // Tuesday
const at = (h: number, m = 0) => new Date(zonedToUtc(DATE, h * 60 + m, TZ)).toISOString();

const carlos: StaffMember = {
  id: "stf-carlos",
  name: "Carlos",
  role: "owner",
  color: "#f59e0b",
  serviceIds: ["svc-corte"],
  weeklyHours: {
    0: [],
    1: [],
    2: [
      { start: "10:00", end: "14:00" },
      { start: "15:00", end: "20:00" },
    ],
    3: [],
    4: [],
    5: [],
    6: [],
  },
};
const service: Service = {
  id: "svc-corte",
  name: "Corte clásico",
  durationMin: 45,
  priceCents: 3000,
  depositCents: 0,
  active: true,
};
const customer: CustomerSummary = {
  id: "cus-1",
  name: "Luis Quispe",
  phone: "+51987654300",
  marketingConsent: true,
  visits: 3,
  noShows: 0,
  cancellations: 0,
  spentCents: 9000,
};
const booking: Booking = {
  id: "bkg-1",
  businessId: "b",
  staffId: carlos.id,
  serviceId: service.id,
  customerId: customer.id,
  startsAt: at(11),
  endsAt: at(11, 45),
  status: "confirmed",
  priceCents: 3000,
  depositCents: 0,
  depositPaid: false,
  createdAt: at(9),
};
const lookups = {
  staff: new Map([[carlos.id, carlos]]),
  services: new Map([[service.id, service]]),
  customers: new Map([[customer.id, customer]]),
};
const columns: GridColumn[] = [{ key: carlos.id, date: DATE, staff: carlos, header: "Carlos", isToday: false }];

function renderGrid(overrides: Partial<Parameters<typeof TimeGrid>[0]> = {}) {
  const props = {
    columns,
    bookings: [booking],
    timeOff: [{ id: "off-1", staffId: carlos.id, startsAt: at(16), endsAt: at(17), reason: "Trámite personal" }],
    tz: TZ,
    hours: visibleHours([carlos]),
    lookups,
    onSlotClick: vi.fn(),
    onEventClick: vi.fn(),
    ...overrides,
  };
  render(<TimeGrid {...props} />);
  return props;
}

describe("visibleHours", () => {
  it("spans from the earliest start to the latest close, in whole hours", () => {
    expect(visibleHours([carlos])).toEqual({ startMin: 10 * 60, endMin: 20 * 60 });
  });
});

describe("TimeGrid", () => {
  it("renders each working range as a button with an accessible name", () => {
    renderGrid();
    expect(screen.getByRole("button", { name: "Nueva cita con Carlos, 10:00 a. m. a 2:00 p. m." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nueva cita con Carlos, 3:00 p. m. a 8:00 p. m." })).toBeInTheDocument();
  });

  it("activating a range with the keyboard proposes its start time", async () => {
    const user = userEvent.setup();
    const props = renderGrid();
    screen.getByRole("button", { name: /Nueva cita con Carlos, 3:00 p\. m\./ }).focus();
    await user.keyboard("{Enter}");
    expect(props.onSlotClick).toHaveBeenCalledWith(carlos.id, at(15));
  });

  it("renders bookings as buttons that open the details", async () => {
    const user = userEvent.setup();
    const props = renderGrid();
    const event = screen.getByRole("button", { name: /Luis Quispe/ });
    expect(within(event).getByText(/Corte clásico/)).toBeInTheDocument();
    await user.click(event);
    expect(props.onEventClick).toHaveBeenCalledWith(booking);
    expect(props.onSlotClick).not.toHaveBeenCalled();
  });

  it("shows time off with its reason", () => {
    renderGrid();
    expect(screen.getByText("Trámite personal")).toBeInTheDocument();
  });
});
