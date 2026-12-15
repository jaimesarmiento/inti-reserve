/**
 * Screen reader announcements for actions whose result is not otherwise read
 * out, typically because the dialog that started them closes ("Cita creada").
 *
 * One visually hidden live region lives in <body>, outside React, so a
 * message survives the component that sent it unmounting. Screen readers
 * only announce changes to a region that already exists, so the panel creates
 * it on mount (`ensureAnnouncer`) and each message is written on the next
 * tick, after clearing the previous one (so repeating a message is announced
 * again).
 */

const ID = "app-announcer";
let pending: ReturnType<typeof setTimeout> | undefined;

function region(): HTMLElement {
  let el = document.getElementById(ID);
  if (!el) {
    el = document.createElement("div");
    el.id = ID;
    el.className = "sr-only";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.setAttribute("aria-atomic", "true");
    document.body.appendChild(el);
  }
  return el;
}

export function ensureAnnouncer() {
  region();
}

/** Politely reads `message` out to screen readers (no visual change). */
export function announce(message: string) {
  const el = region();
  el.textContent = "";
  clearTimeout(pending);
  pending = setTimeout(() => {
    el.textContent = message;
  }, 50);
}

/** Tests only: removes the region and any pending message. */
export function resetAnnouncer() {
  clearTimeout(pending);
  document.getElementById(ID)?.remove();
}
