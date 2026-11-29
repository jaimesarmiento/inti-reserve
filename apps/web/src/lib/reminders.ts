import { formatPEN } from "@inti-reserve/shared";
import { formatDateLong, formatTime } from "./utils";

export type ReminderDay = "today" | "tomorrow";

export interface ReminderInput {
  customerName: string;
  businessName: string;
  address?: string;
  serviceName: string;
  staffName?: string;
  /** Local date of the booking (YYYY-MM-DD). */
  date: string;
  startsAt: string;
  timeZone: string;
  day: ReminderDay;
  /** Deposit still to be paid, if any. */
  pendingDepositCents?: number;
  /** The customer's own link to reschedule or cancel (/cita/<code>). */
  manageUrl?: string;
  yapeNumber?: string;
}

/**
 * WhatsApp reminder text for a booking (user-facing, so in Spanish). It names
 * the day explicitly besides "hoy"/"mañana", so it stays clear if read late.
 */
/**
 * Apology when the business blocks a booked time (an emergency): it names the
 * booking and points to the customer's page to pick another time.
 */
export function apologyMessage(input: {
  customerName: string;
  businessName: string;
  date: string;
  startsAt: string;
  timeZone: string;
  manageUrl?: string;
}): string {
  const firstName = input.customerName.trim().split(/\s+/)[0] ?? "";
  const date = formatDateLong(input.date, input.timeZone).toLowerCase().replace(",", "");
  const lines = [
    `Hola ${firstName}, te escribimos de ${input.businessName}. Lo sentimos: tuvimos un imprevisto y no podremos atenderte el ${date} a las ${formatTime(input.startsAt, input.timeZone)}.`,
    input.manageUrl
      ? `Elige otro horario aquí: ${input.manageUrl}\nO respóndenos y lo coordinamos. ¡Gracias por entender!`
      : "Respóndenos y te ayudamos a elegir otro horario. ¡Gracias por entender!",
  ];
  return lines.join("\n\n");
}

export function reminderMessage(input: ReminderInput): string {
  const firstName = input.customerName.trim().split(/\s+/)[0] ?? "";
  // "mañana miércoles 25 de noviembre"
  const date = formatDateLong(input.date, input.timeZone).toLowerCase().replace(",", "");
  const when = `${input.day === "today" ? "hoy" : "mañana"} ${date}`;
  const withWhom = input.staffName ? ` con ${input.staffName}` : "";
  const where = input.address ? ` (${input.address})` : "";

  const lines = [
    `¡Hola ${firstName}! Te recordamos tu cita de ${input.serviceName} ${when}, a las ${formatTime(input.startsAt, input.timeZone)}${withWhom} en ${input.businessName}${where}.`,
  ];
  if (input.pendingDepositCents) {
    const yape = input.yapeNumber ? ` por Yape al ${input.yapeNumber}` : "";
    lines.push(`Para confirmarla falta tu adelanto de ${formatPEN(input.pendingDepositCents)}${yape}.`);
  }
  lines.push(
    input.manageUrl
      ? `Si no puedes venir, cámbiala o cancélala aquí: ${input.manageUrl}\n¡Te esperamos!`
      : "Si no puedes venir, respóndenos por aquí para darle el horario a otra persona. ¡Te esperamos!",
  );
  return lines.join("\n\n");
}
