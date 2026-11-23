import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Booking, BookingStatus } from "@inti-reserve/shared";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import type { DemoState } from "@/lib/mock-data";
import { BookingDrawer } from "./booking-drawer";
import { BookingForm, type BookingFormIntent } from "./booking-form";

/** Datos de configuración del negocio que usan todas las pantallas del panel. */
export function usePanelData() {
  return useQuery({ queryKey: ["dashboard"], queryFn: api.getDashboard });
}

export function useLookups(state: DemoState | undefined) {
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
    mutationFn: ({ id, ...patch }: { id: string; status?: BookingStatus; depositPaid?: boolean }) =>
      api.updateBooking(id, patch),
    onSuccess: () => void qc.invalidateQueries(),
  });
}

interface PanelActions {
  openNewBooking: (prefill?: { date?: string; staffId?: string; startsAt?: string }) => void;
  openReschedule: (booking: Booking) => void;
  openDetails: (booking: Booking) => void;
}

const Ctx = createContext<PanelActions | null>(null);

export function usePanelActions() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePanelActions fuera de PanelProvider");
  return ctx;
}

/** Monta los diálogos compartidos (nueva cita, reprogramar, detalle) una sola vez. */
export function PanelProvider({ children }: { children: ReactNode }) {
  const [form, setForm] = useState<BookingFormIntent | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);

  const actions = useMemo<PanelActions>(
    () => ({
      openNewBooking: (prefill) => setForm({ kind: "new", ...prefill }),
      openReschedule: (booking) => {
        setDetailsId(null);
        setForm({ kind: "reschedule", booking });
      },
      openDetails: (booking) => setDetailsId(booking.id),
    }),
    [],
  );

  return (
    <Ctx.Provider value={actions}>
      {children}
      <BookingForm intent={form} onClose={() => setForm(null)} />
      <BookingDrawer bookingId={detailsId} onClose={() => setDetailsId(null)} />
    </Ctx.Provider>
  );
}
