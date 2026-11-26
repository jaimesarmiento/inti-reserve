/**
 * Outgoing email. The transport is picked with MAIL_TRANSPORT:
 *
 * - `console` (default in development): prints the email to the API logs, so
 *   links can be opened locally without an email provider.
 * - `memory` (default in tests): keeps the emails in an in-memory outbox that
 *   tests (and the e2e tests, through a dev-only route) can read.
 *
 * A real provider is added when the app is deployed; callers only depend on
 * `sendEmail`, so it is a new transport here and nothing else.
 */

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

type Transport = "console" | "memory";

export const mailTransport: Transport =
  (process.env.MAIL_TRANSPORT as Transport | undefined) ?? (process.env.NODE_ENV === "test" ? "memory" : "console");

if (process.env.NODE_ENV === "production") {
  console.warn(`[mail] MAIL_TRANSPORT=${mailTransport}: emails are not delivered to anyone.`);
}

const outbox: Email[] = [];
const OUTBOX_LIMIT = 100;

/** Sends an email. Memory delivery is synchronous, so a test can read it right after the request. */
export async function sendEmail(email: Email): Promise<void> {
  if (mailTransport === "memory") {
    outbox.push(email);
    if (outbox.length > OUTBOX_LIMIT) outbox.shift();
    return;
  }
  console.info(`[mail] To: ${email.to}\n[mail] Subject: ${email.subject}\n${email.text}`);
}

/** Latest email sent to an address (memory transport only). */
export function lastEmailTo(to: string): Email | undefined {
  return outbox.findLast((e) => e.to.toLowerCase() === to.toLowerCase());
}
