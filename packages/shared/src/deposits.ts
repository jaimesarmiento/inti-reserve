/**
 * Deposit rules. A service sets how much (depositCents); the business decides
 * who pays it. Shared by the API and the demo so both behave the same.
 */

export const DEPOSIT_POLICIES = [
  "always", // every online booking of a service with a deposit
  "new_or_no_show", // only customers without a completed visit, or with a past no-show
  "never",
] as const;
export type DepositPolicy = (typeof DEPOSIT_POLICIES)[number];

/** Minutes a customer has to send the deposit before the slot is released. */
export const DEPOSIT_HOLD_OPTIONS = [30, 60, 120, 240, 720, 1440] as const;
export const DEFAULT_DEPOSIT_HOLD_MIN = 120;

/** A customer's track record at this business (none for a first-time customer). */
export interface CustomerHistory {
  completed: number;
  noShows: number;
}

export interface DepositRuleInput {
  policy: DepositPolicy;
  serviceDepositCents: number;
  /** Without a Yape number the customer has no way to pay, so no deposit is asked. */
  yapeNumber?: string | null;
  history: CustomerHistory;
  /** Booked from the panel by someone who trusts the customer. */
  waived?: boolean;
}

/** Deposit this booking requires, in cents (0 = none). */
export function requiredDepositCents(input: DepositRuleInput): number {
  if (input.serviceDepositCents <= 0 || !input.yapeNumber || input.waived) return 0;
  switch (input.policy) {
    case "never":
      return 0;
    case "always":
      return input.serviceDepositCents;
    case "new_or_no_show":
      return input.history.completed === 0 || input.history.noShows > 0 ? input.serviceDepositCents : 0;
  }
}

/** The deposit is due after the hold time, but never later than the booking itself. */
export function depositDueAt(createdAt: number, startsAt: number, holdMin: number): number {
  return Math.min(createdAt + holdMin * 60_000, startsAt);
}
