import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Booking, StaffRole, UpdateBookingInput } from "@inti-reserve/shared";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { announce, ensureAnnouncer } from "@/lib/announce";
import { accountApi, api, type PanelState } from "@/lib/api";
import { selectedBusinessId } from "@/lib/business";
import { isDemo } from "@/lib/mode";
import { BookingDrawer } from "./booking-drawer";
import { BookingForm, type BookingFormIntent } from "./booking-form";
import { WalkInForm } from "./walk-in-form";
import { BlockTimeForm, type BlockTimeIntent } from "./block-time-form";

/** Business configuration data used by every panel screen. */
export function usePanelData() {
  return useQuery({ queryKey: ["dashboard"], queryFn: api.getDashboard });
}

/** Signed-in account (real API only; the demo has no account). */
export function useAccount() {
  return useQuery({ queryKey: ["me"], queryFn: accountApi.me, enabled: !isDemo(), staleTime: 5 * 60_000 });
}

/**
 * The user's membership in the active business: the selected one if it is
 * still valid, otherwise the oldest (same default as the API).
 */
export function useMembership() {
  const { data } = useAccount();
  const selected = selectedBusinessId();
  return data?.businesses.find((b) => b.id === selected) ?? data?.businesses[0];
}

/** The user's role in the active business. The demo browses as owner. */
export function useRole(): StaffRole {
  const membership = useMembership();
  if (isDemo()) return "owner";
  return membership?.role ?? "staff";
}

/** Owner and admin change the configuration; a staff member can only view it. */
export const useCanManage = () => useRole() !== "staff";

export function useLookups(state: PanelState | undefined) {
  return useMemo(() => {
    const staff = new Map(state?.staff.map((s) => [s.id, s]));
    const services = new Map(state?.services.map((s) => [s.id, s]));
    const customers = new Map(state?.customers.map((c) => [c.id, c]));
    return { staff, services, customers };
  }, [state]);
}

export function useUpdateBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string } & UpdateBookingInput) => api.updateBooking(id, patch),
    onSuccess: (_, patch) => {
      void qc.invalidateQueries();
      announce(bookingUpdateMessage(patch));
    },
    onError: () => announce("No se pudo actualizar la cita. Inténtalo otra vez."),
  });
}

/** What a booking change did, for screen readers (the buttons give no other feedback). */
export function bookingUpdateMessage(patch: UpdateBookingInput): string {
  if (patch.depositPaid === true) return "Adelanto recibido: la cita quedó confirmada.";
  if (patch.depositPaid === false) return "Adelanto marcado como pendiente.";
  if (patch.reminded === true) return "Recordatorio marcado como enviado.";
  if (patch.reminded === false) return "Recordatorio marcado como no enviado.";
  switch (patch.status) {
    case "cancelled":
      return "Cita cancelada.";
    case "completed":
      return "Cita marcada como atendida.";
    case "no_show":
      return "Cita marcada como ausencia.";
    case "confirmed":
      return "Cita confirmada.";
    default:
      return "Cita actualizada.";
  }
}

interface PanelActions {
  openNewBooking: (prefill?: { date?: string; staffId?: string; startsAt?: string }) => void;
  openReschedule: (booking: Booking) => void;
  openDetails: (booking: Booking) => void;
  /** "Atender ahora": a customer who walks in without a booking. */
  openWalkIn: () => void;
  /** Quick block for an emergency (rest of today, a day or a few hours). */
  openBlockTime: (prefill?: BlockTimeIntent) => void;
}

const Ctx = createContext<PanelActions | null>(null);

export function usePanelActions() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePanelActions fuera de PanelProvider");
  return ctx;
}

/** Mounts the shared dialogs (new booking, reschedule, details) once. */
export function PanelProvider({ children }: { children: ReactNode }) {
  const [form, setForm] = useState<BookingFormIntent | null>(null);
  // The open booking is stored whole: it can come from any agenda range.
  const [details, setDetails] = useState<Booking | null>(null);
  const [walkIn, setWalkIn] = useState(false);
  const [block, setBlock] = useState<BlockTimeIntent | null>(null);
  // The live region must exist before the first message to be announced.
  useEffect(ensureAnnouncer, []);

  const actions = useMemo<PanelActions>(
    () => ({
      openNewBooking: (prefill) => setForm({ kind: "new", ...prefill }),
      openReschedule: (booking) => {
        setDetails(null);
        setForm({ kind: "reschedule", booking });
      },
      openDetails: setDetails,
      openWalkIn: () => setWalkIn(true),
      openBlockTime: (prefill) => setBlock(prefill ?? {}),
    }),
    [],
  );

  return (
    <Ctx.Provider value={actions}>
      {children}
      <BookingForm intent={form} onClose={() => setForm(null)} />
      <BookingDrawer booking={details} onChange={setDetails} onClose={() => setDetails(null)} />
      <WalkInForm open={walkIn} onClose={() => setWalkIn(false)} />
      <BlockTimeForm intent={block} onClose={() => setBlock(null)} />
    </Ctx.Provider>
  );
}
