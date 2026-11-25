import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Booking, BookingStatus, StaffRole } from "@inti-reserve/shared";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { accountApi, api, type PanelState } from "@/lib/api";
import { isDemo } from "@/lib/mode";
import { BookingDrawer } from "./booking-drawer";
import { BookingForm, type BookingFormIntent } from "./booking-form";

/** Datos de configuración del negocio que usan todas las pantallas del panel. */
export function usePanelData() {
  return useQuery({ queryKey: ["dashboard"], queryFn: api.getDashboard });
}

/** Cuenta con sesión (solo con la API real; en el demo no hay cuenta). */
export function useAccount() {
  return useQuery({ queryKey: ["me"], queryFn: accountApi.me, enabled: !isDemo(), staleTime: 5 * 60_000 });
}

/** Rol del usuario en el negocio activo. En el demo se navega como dueño. */
export function useRole(): StaffRole {
  const { data } = useAccount();
  if (isDemo()) return "owner";
  return data?.businesses[0]?.role ?? "staff";
}

/** Dueño y administrador cambian la configuración; un profesional solo la ve. */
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
  // La cita abierta se guarda entera: puede venir de cualquier rango de la agenda.
  const [details, setDetails] = useState<Booking | null>(null);

  const actions = useMemo<PanelActions>(
    () => ({
      openNewBooking: (prefill) => setForm({ kind: "new", ...prefill }),
      openReschedule: (booking) => {
        setDetails(null);
        setForm({ kind: "reschedule", booking });
      },
      openDetails: setDetails,
    }),
    [],
  );

  return (
    <Ctx.Provider value={actions}>
      {children}
      <BookingForm intent={form} onClose={() => setForm(null)} />
      <BookingDrawer booking={details} onChange={setDetails} onClose={() => setDetails(null)} />
    </Ctx.Provider>
  );
}
