import { addDays, localDateOf, type Booking } from "@inti-reserve/shared";
import { BellRing, Check, MessageCircle, Undo2 } from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Segmented } from "@/components/ui/field";
import type { PanelState } from "@/lib/api";
import { reminderMessage, type ReminderDay } from "@/lib/reminders";
import { useNow } from "@/lib/use-now";
import { formatTime, whatsappLink } from "@/lib/utils";
import { useLookups, useMembership, useRole, useUpdateBooking } from "./panel-context";

const REMINDABLE = new Set<Booking["status"]>(["confirmed", "pending_deposit"]);

/**
 * Manual WhatsApp reminders: the day's upcoming bookings, each with a
 * prefilled message. Opening WhatsApp marks the booking as reminded, so the
 * rest of the team does not send it twice. Only customers who agreed to
 * reminders get the button. A staff member only sees their own bookings.
 */
export function RemindersCard({ state, bookings, today }: { state: PanelState; bookings: Booking[]; today: string }) {
  const [day, setDay] = useState<ReminderDay>("tomorrow");
  const now = useNow();
  const role = useRole();
  const membership = useMembership();
  const lookups = useLookups(state);
  const update = useUpdateBooking();
  const { business } = state;
  const tz = business.timeZone;
  const date = day === "today" ? today : addDays(today, 1);

  const list = bookings
    .filter(
      (b) =>
        REMINDABLE.has(b.status) &&
        localDateOf(Date.parse(b.startsAt), tz) === date &&
        Date.parse(b.startsAt) > now &&
        (role !== "staff" || b.staffId === membership?.staffId),
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const allowed = list.filter((b) => lookups.customers.get(b.customerId)?.marketingConsent);
  const sent = allowed.filter((b) => b.reminderSentAt).length;

  return (
    <Card className="p-5 sm:p-6" role="region" aria-labelledby="reminders-title">
      <CardHeader
        title={
          <span id="reminders-title" className="flex items-center gap-2">
            <BellRing className="size-5 text-muted" aria-hidden /> Recordatorios por WhatsApp
          </span>
        }
        subtitle={
          allowed.length === 0
            ? "Un mensaje a tiempo reduce las ausencias"
            : `${sent} de ${allowed.length} ${allowed.length === 1 ? "enviado" : "enviados"}`
        }
        action={
          <Segmented<ReminderDay>
            value={day}
            onChange={setDay}
            options={[
              { value: "tomorrow", label: "Mañana" },
              { value: "today", label: "Hoy" },
            ]}
          />
        }
      />

      {list.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-soft p-6 text-center text-sm text-muted">
          {day === "today" ? "No quedan citas por recordar hoy." : "Mañana no hay citas por recordar."}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {list.map((b) => {
            const customer = lookups.customers.get(b.customerId);
            const service = lookups.services.get(b.serviceId);
            const staff = lookups.staff.get(b.staffId);
            const name = customer?.name ?? "Cliente";
            const time = formatTime(b.startsAt, tz);
            return (
              <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                <Avatar name={name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{name}</p>
                  <p className="truncate text-xs text-muted">
                    <span className="font-semibold text-fg tabular-nums">{time}</span> · {service?.name} · {staff?.name}
                  </p>
                </div>

                {!customer?.marketingConsent || !customer.phone ? (
                  <span className="text-xs text-muted">No aceptó recordatorios</span>
                ) : b.reminderSentAt ? (
                  <div className="flex items-center gap-1">
                    <Badge dot className="bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">
                      Recordado · {formatTime(b.reminderSentAt, tz)}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Marcar a ${name} como no recordado`}
                      title="Marcar como no recordado"
                      disabled={update.isPending}
                      onClick={() => update.mutate({ id: b.id, reminded: false })}
                    >
                      <Undo2 />
                    </Button>
                  </div>
                ) : (
                  <a
                    href={whatsappLink(
                      customer.phone,
                      reminderMessage({
                        customerName: name,
                        businessName: business.name,
                        address: business.address,
                        serviceName: service?.name ?? "tu servicio",
                        staffName: staff?.name,
                        date,
                        startsAt: b.startsAt,
                        timeZone: tz,
                        day,
                        pendingDepositCents:
                          b.status === "pending_deposit" && !b.depositPaid ? b.depositCents : undefined,
                        yapeNumber: business.yapeNumber,
                        manageUrl: b.manageCode && `${window.location.origin}/cita/${b.manageCode}`,
                      }),
                    )}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Recordar a ${name} por WhatsApp, cita de las ${time}`}
                    onClick={() => update.mutate({ id: b.id, reminded: true })}
                    className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#25D366] px-3 text-sm font-medium text-[#06301a] hover:brightness-95"
                  >
                    <MessageCircle className="size-4" aria-hidden /> Recordar
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Always mounted, so screen readers announce when the last one is sent. */}
      <p role="status" className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
        {allowed.length > 0 && sent === allowed.length && (
          <>
            <Check className="mt-4 size-4" aria-hidden />
            <span className="mt-4">
              Todos los recordatorios de {day === "today" ? "hoy" : "mañana"} están enviados.
            </span>
          </>
        )}
      </p>
    </Card>
  );
}
