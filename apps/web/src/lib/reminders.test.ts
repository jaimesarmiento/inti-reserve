import { describe, expect, it } from "vitest";
import { apologyMessage, reminderMessage, type ReminderInput } from "./reminders";

const base: ReminderInput = {
  customerName: "Luis Quispe",
  businessName: "Barbería Inti",
  serviceName: "Corte clásico",
  staffName: "Diego",
  date: "2026-11-25",
  startsAt: "2026-11-25T20:00:00.000Z", // 3:00 p. m. in Lima
  timeZone: "America/Lima",
  day: "tomorrow",
};

describe("reminderMessage", () => {
  it("greets by first name and names the day, time, staff member and business", () => {
    const text = reminderMessage(base);
    expect(text).toMatch(
      /^¡Hola Luis! Te recordamos tu cita de Corte clásico mañana miércoles 25 de noviembre, a las 3:00 p\. m\. con Diego en Barbería Inti\./,
    );
    expect(text).toContain("Si no puedes venir, respóndenos por aquí");
    expect(text).not.toContain("adelanto");
  });

  it("says 'hoy' for same-day reminders and adds the address when there is one", () => {
    const text = reminderMessage({ ...base, day: "today", address: "Av. Larco 123, Miraflores" });
    expect(text).toContain("hoy miércoles 25 de noviembre");
    expect(text).toContain("en Barbería Inti (Av. Larco 123, Miraflores).");
  });

  it("asks for a pending deposit, with the Yape number when known", () => {
    // Intl separates "S/" and the amount with a no-break space.
    expect(reminderMessage({ ...base, pendingDepositCents: 1000, yapeNumber: "987 654 321" })).toMatch(
      /Para confirmarla falta tu adelanto de S\/\s10\.00 por Yape al 987 654 321\./,
    );
    expect(reminderMessage({ ...base, pendingDepositCents: 1000 })).toMatch(/falta tu adelanto de S\/\s10\.00\.$/m);
  });
});

describe("reminderMessage with the customer's link", () => {
  it("offers to reschedule or cancel through the link", () => {
    const text = reminderMessage({ ...base, manageUrl: "https://inti.pe/cita/abc" });
    expect(text).toContain("Si no puedes venir, cámbiala o cancélala aquí: https://inti.pe/cita/abc");
    expect(text).not.toContain("respóndenos por aquí");
  });
});

describe("apologyMessage", () => {
  const input = {
    customerName: "Luis Quispe",
    businessName: "Barbería Inti",
    date: "2026-11-25",
    startsAt: "2026-11-25T20:00:00.000Z",
    timeZone: "America/Lima",
  };

  it("apologizes for the specific booking and links to pick another time", () => {
    const text = apologyMessage({ ...input, manageUrl: "https://inti.pe/cita/abc" });
    expect(text).toMatch(
      /^Hola Luis, te escribimos de Barbería Inti\. Lo sentimos: tuvimos un imprevisto y no podremos atenderte el miércoles 25 de noviembre a las 3:00 p\. m\./,
    );
    expect(text).toContain("Elige otro horario aquí: https://inti.pe/cita/abc");
  });

  it("asks to reply when there is no link", () => {
    expect(apologyMessage(input)).toContain("Respóndenos y te ayudamos a elegir otro horario.");
  });
});
