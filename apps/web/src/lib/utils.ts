import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { DEMO_ONLY } from "./mode";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function formatDateLong(date: string, timeZone: string): string {
  // Using noon UTC keeps the day from shifting when formatting in another time zone.
  const d = new Date(`${date}T12:00:00Z`);
  return capitalize(
    new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone }).format(d),
  );
}

export function formatDateShort(date: string, timeZone: string): { weekday: string; day: string } {
  const d = new Date(`${date}T12:00:00Z`);
  return {
    weekday: capitalize(new Intl.DateTimeFormat("es-PE", { weekday: "short", timeZone }).format(d).replace(".", "")),
    day: new Intl.DateTimeFormat("es-PE", { day: "numeric", timeZone }).format(d),
  };
}

export function formatTime(iso: string | number, timeZone: string): string {
  return new Intl.DateTimeFormat("es-PE", { hour: "numeric", minute: "2-digit", hour12: true, timeZone })
    .format(new Date(iso))
    .replace(/\s/g, " ");
}

export function whatsappLink(phoneE164: string, text: string): string {
  // The public demo's made-up numbers may belong to real people: never address them.
  const phone = DEMO_ONLY ? "" : phoneE164.replace(/\D/g, "");
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}
