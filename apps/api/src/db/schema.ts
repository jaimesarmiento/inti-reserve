import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { BOOKING_STATUSES, DEFAULT_DEPOSIT_HOLD_MIN, DEPOSIT_POLICIES, STAFF_ROLES } from "@inti-reserve/shared";
import { user } from "./auth-schema";

export * from "./auth-schema";

/**
 * Multi-tenant model: every business table has `business_id`.
 *
 * Three isolation layers:
 *  1. API queries always filter by business.
 *  2. Composite FKs (business_id, id) prevent mixing, e.g., one business's
 *     staff member with another business's booking.
 *  3. Row Level Security (migration 0001) filters by `app.business_id`.
 *
 * The exclusion constraint that prevents overlapping bookings also lives in
 * migration 0001, written by hand in SQL.
 */

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const businessId = () =>
  uuid("business_id")
    .notNull()
    .references(() => businesses.id, { onDelete: "cascade" });

export const bookingStatus = pgEnum("booking_status", BOOKING_STATUSES);
export const staffRole = pgEnum("staff_role", STAFF_ROLES);
export const depositPolicy = pgEnum("deposit_policy", DEPOSIT_POLICIES);

export const businesses = pgTable("businesses", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  address: text("address"),
  phone: text("phone"),
  timeZone: text("time_zone").notNull().default("America/Lima"),
  minNoticeMin: integer("min_notice_min").notNull().default(60),
  maxAdvanceDays: integer("max_advance_days").notNull().default(30),
  slotStepMin: integer("slot_step_min").notNull().default(15),
  yapeNumber: text("yape_number"),
  depositPolicy: depositPolicy("deposit_policy").notNull().default("always"),
  depositHoldMin: integer("deposit_hold_min").notNull().default(DEFAULT_DEPOSIT_HOLD_MIN),
  createdAt: createdAt(),
});

export const staff = pgTable(
  "staff",
  {
    id: id(),
    businessId: businessId(),
    /** Better Auth user, if this staff member signs in to the panel. */
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    role: staffRole("role").notNull().default("staff"),
    color: text("color").notNull().default("#f59e0b"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    unique("staff_business_id_id").on(t.businessId, t.id),
    // An account belongs to each business at most once.
    unique("staff_business_user").on(t.businessId, t.userId),
    index("staff_user_idx").on(t.userId),
  ],
);

export const services = pgTable(
  "services",
  {
    id: id(),
    businessId: businessId(),
    name: text("name").notNull(),
    description: text("description"),
    durationMin: integer("duration_min").notNull(),
    priceCents: integer("price_cents").notNull(),
    depositCents: integer("deposit_cents").notNull().default(0),
    rebookAfterDays: integer("rebook_after_days"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    unique("services_business_id_id").on(t.businessId, t.id),
    check("services_duration_positive", sql`${t.durationMin} > 0`),
    check("services_deposit_le_price", sql`${t.depositCents} between 0 and ${t.priceCents}`),
  ],
);

export const staffServices = pgTable(
  "staff_services",
  {
    businessId: uuid("business_id").notNull(),
    staffId: uuid("staff_id").notNull(),
    serviceId: uuid("service_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.staffId, t.serviceId] }),
    foreignKey({ columns: [t.businessId, t.staffId], foreignColumns: [staff.businessId, staff.id] }).onDelete(
      "cascade",
    ),
    foreignKey({ columns: [t.businessId, t.serviceId], foreignColumns: [services.businessId, services.id] }).onDelete(
      "cascade",
    ),
  ],
);

/** Recurring weekly hours. weekday: 0 = Sunday … 6 = Saturday. Minutes since local midnight. */
export const workingHours = pgTable(
  "working_hours",
  {
    id: id(),
    businessId: uuid("business_id").notNull(),
    staffId: uuid("staff_id").notNull(),
    weekday: smallint("weekday").notNull(),
    startMin: smallint("start_min").notNull(),
    endMin: smallint("end_min").notNull(),
  },
  (t) => [
    foreignKey({ columns: [t.businessId, t.staffId], foreignColumns: [staff.businessId, staff.id] }).onDelete(
      "cascade",
    ),
    check("working_hours_weekday", sql`${t.weekday} between 0 and 6`),
    check("working_hours_range", sql`${t.startMin} >= 0 and ${t.endMin} <= 1440 and ${t.startMin} < ${t.endMin}`),
    index("working_hours_staff_idx").on(t.staffId, t.weekday),
  ],
);

/** Vacations, breaks and one-off blocks. */
export const timeOff = pgTable(
  "time_off",
  {
    id: id(),
    businessId: uuid("business_id").notNull(),
    staffId: uuid("staff_id").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    reason: text("reason"),
  },
  (t) => [
    foreignKey({ columns: [t.businessId, t.staffId], foreignColumns: [staff.businessId, staff.id] }).onDelete(
      "cascade",
    ),
    check("time_off_range", sql`${t.startsAt} < ${t.endsAt}`),
    index("time_off_staff_idx").on(t.staffId, t.startsAt),
  ],
);

export const customers = pgTable(
  "customers",
  {
    id: id(),
    businessId: businessId(),
    name: text("name").notNull(),
    /** E.164. Null only for the business's single anonymous walk-in customer. */
    phone: text("phone"),
    marketingConsent: boolean("marketing_consent").notNull().default(false),
    consentAt: timestamp("consent_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("customers_business_id_id").on(t.businessId, t.id),
    unique("customers_business_phone").on(t.businessId, t.phone),
    // At most one anonymous ("Cliente de paso") customer per business.
    uniqueIndex("customers_business_anonymous")
      .on(t.businessId)
      .where(sql`${t.phone} is null`),
  ],
);

export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    // Direct cascading FK: deleting a business (e.g. on account deletion) deletes its history.
    businessId: businessId(),
    staffId: uuid("staff_id").notNull(),
    serviceId: uuid("service_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: bookingStatus("status").notNull().default("confirmed"),
    /** Price and deposit frozen at booking time: editing the service does not alter past bookings. */
    priceCents: integer("price_cents").notNull(),
    depositCents: integer("deposit_cents").notNull().default(0),
    depositPaid: boolean("deposit_paid").notNull().default(false),
    notes: text("notes"),
    /** When someone on the team sent the customer a reminder (manually, by WhatsApp). Cleared on reschedule. */
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    /** Recorded with "Atender ahora": the customer came in without a booking. */
    walkIn: boolean("walk_in").notNull().default(false),
    /** An unpaid deposit past this instant cancels the booking (see expireUnpaidDeposits). */
    depositDueAt: timestamp("deposit_due_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.businessId, t.staffId], foreignColumns: [staff.businessId, staff.id] }),
    foreignKey({ columns: [t.businessId, t.serviceId], foreignColumns: [services.businessId, services.id] }),
    foreignKey({ columns: [t.businessId, t.customerId], foreignColumns: [customers.businessId, customers.id] }),
    check("bookings_range", sql`${t.startsAt} < ${t.endsAt}`),
    index("bookings_business_starts_idx").on(t.businessId, t.startsAt),
    index("bookings_customer_idx").on(t.customerId, t.startsAt),
  ],
);

/**
 * Team invitations: a one-time link that lets a person create (or use) an
 * account and claim an existing staff record, inheriting its role, services
 * and hours.
 *
 * Only a SHA-256 hash of the token is stored, never the token itself: a
 * database leak does not expose usable links. RLS (migration 0005) exposes
 * rows to the active business, and to a lookup by token hash so the invitee,
 * who is not a member yet, can read and accept it.
 */
export const invitations = pgTable(
  "invitations",
  {
    id: id(),
    businessId: businessId(),
    staffId: uuid("staff_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedByUserId: text("accepted_by_user_id").references(() => user.id, { onDelete: "set null" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.businessId, t.staffId], foreignColumns: [staff.businessId, staff.id] }).onDelete(
      "cascade",
    ),
    index("invitations_staff_idx").on(t.staffId),
  ],
);
