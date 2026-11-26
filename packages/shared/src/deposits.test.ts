import { describe, expect, it } from "vitest";
import { depositDueAt, requiredDepositCents, type DepositRuleInput } from "./deposits";

const base: DepositRuleInput = {
  policy: "new_or_no_show",
  serviceDepositCents: 1000,
  yapeNumber: "987000111",
  history: { completed: 0, noShows: 0 },
};

describe("requiredDepositCents", () => {
  it("asks a first-time customer for the deposit", () => {
    expect(requiredDepositCents(base)).toBe(1000);
  });

  it("does not ask a regular customer without no-shows", () => {
    expect(requiredDepositCents({ ...base, history: { completed: 3, noShows: 0 } })).toBe(0);
  });

  it("asks a regular customer who missed a booking before", () => {
    expect(requiredDepositCents({ ...base, history: { completed: 3, noShows: 1 } })).toBe(1000);
  });

  it("'always' asks everyone and 'never' asks no one", () => {
    const regular = { completed: 5, noShows: 0 };
    expect(requiredDepositCents({ ...base, policy: "always", history: regular })).toBe(1000);
    expect(requiredDepositCents({ ...base, policy: "never" })).toBe(0);
  });

  it("asks nothing for a service without a deposit, without a Yape number, or when waived", () => {
    expect(requiredDepositCents({ ...base, serviceDepositCents: 0 })).toBe(0);
    expect(requiredDepositCents({ ...base, yapeNumber: undefined })).toBe(0);
    expect(requiredDepositCents({ ...base, yapeNumber: "" })).toBe(0);
    expect(requiredDepositCents({ ...base, policy: "always", waived: true })).toBe(0);
  });
});

describe("depositDueAt", () => {
  const created = Date.parse("2026-11-26T15:00:00Z");

  it("gives the hold time to pay", () => {
    expect(depositDueAt(created, Date.parse("2026-11-28T15:00:00Z"), 120)).toBe(Date.parse("2026-11-26T17:00:00Z"));
  });

  it("never runs past the start of the booking", () => {
    const startsAt = Date.parse("2026-11-26T16:00:00Z");
    expect(depositDueAt(created, startsAt, 120)).toBe(startsAt);
  });
});
