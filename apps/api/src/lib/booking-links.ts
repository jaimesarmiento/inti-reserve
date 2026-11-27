import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Links that let a customer see, cancel or reschedule their own booking
 * without an account: /cita/<code>.
 *
 * The code packs the business id, the booking id and an HMAC of both, all in
 * base64url (22 + 22 + 22 characters). Nothing is stored: the server can always
 * recompute the code, so the panel can put it in reminders, and a forged or
 * altered code fails the signature. The business id lets the API open the
 * tenant transaction (RLS) before reading the booking.
 */

// Development and tests use a fixed secret; production must define its own.
const SECRET =
  process.env.BOOKING_LINK_SECRET ?? process.env.BETTER_AUTH_SECRET ?? "dev-secret-solo-para-desarrollo-local-0000";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PART = 22; // a 16-byte value in base64url, without padding

const uuidToB64 = (uuid: string) => Buffer.from(uuid.replace(/-/g, ""), "hex").toString("base64url");
function b64ToUuid(part: string) {
  const hex = Buffer.from(part, "base64url").toString("hex");
  return hex.length === 32
    ? `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
    : null;
}
const sign = (businessId: string, bookingId: string) =>
  createHmac("sha256", SECRET).update(`booking:${businessId}:${bookingId}`).digest().subarray(0, 16);

export function bookingCode(businessId: string, bookingId: string): string {
  return uuidToB64(businessId) + uuidToB64(bookingId) + sign(businessId, bookingId).toString("base64url");
}

/** The ids behind a code, or null if it is malformed or its signature does not match. */
export function readBookingCode(code: string): { businessId: string; bookingId: string } | null {
  if (!/^[A-Za-z0-9_-]{66}$/.test(code)) return null;
  const businessId = b64ToUuid(code.slice(0, PART));
  const bookingId = b64ToUuid(code.slice(PART, 2 * PART));
  if (!businessId || !bookingId || !UUID.test(businessId) || !UUID.test(bookingId)) return null;
  const given = Buffer.from(code.slice(2 * PART), "base64url");
  const expected = sign(businessId, bookingId);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  // The last base64url character of each part carries spare bits: only the exact
  // encoding is accepted, so each booking has a single valid link.
  return bookingCode(businessId, bookingId) === code ? { businessId, bookingId } : null;
}
