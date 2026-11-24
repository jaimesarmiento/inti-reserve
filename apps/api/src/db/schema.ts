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
  uuid,
} from "drizzle-orm/pg-core";
import { BOOKING_STATUSES, STAFF_ROLES } from "@inti-reserve/shared";
import { user } from "./auth-schema";

export * from "./auth-schema";

/**
 * Modelo multi-tenant: toda tabla de negocio lleva `business_id`.
 *
 * Tres capas de aislamiento:
 *  1. Las consultas de la API siempre filtran por negocio.
 *  2. Las FK compuestas (business_id, id) impiden mezclar, por ejemplo, el
 *     profesional de un negocio con la reserva de otro.
 *  3. Row Level Security (migración 0001) filtra por `app.business_id`.
 *
 * La exclusion constraint que impide reservas superpuestas también está en la
 * migración 0001, escrita en SQL a mano.
 */

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const businessId = () =>
  uuid("business_id")
    .notNull()
    .references(() => businesses.id, { onDelete: "cascade" });

export const bookingStatus = pgEnum("booking_status", BOOKING_STATUSES);
export const staffRole = pgEnum("staff_role", STAFF_ROLES);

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
  createdAt: createdAt(),
});

export const staff = pgTable(
  "staff",
  {
    id: id(),
    businessId: businessId(),
    /** Usuario de Better Auth, si este profesional inicia sesión en el panel. */
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    role: staffRole("role").notNull().default("staff"),
    color: text("color").notNull().default("#f59e0b"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    unique("staff_business_id_id").on(t.businessId, t.id),
    // Una cuenta pertenece como máximo una vez a cada negocio.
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

/** Horario semanal recurrente. weekday: 0 = domingo … 6 = sábado. Minutos desde medianoche local. */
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

/** Vacaciones, descansos y bloqueos puntuales. */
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
    /** E.164 */
    phone: text("phone").notNull(),
    marketingConsent: boolean("marketing_consent").notNull().default(false),
    consentAt: timestamp("consent_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("customers_business_id_id").on(t.businessId, t.id),
    unique("customers_business_phone").on(t.businessId, t.phone),
  ],
);

export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    // FK directa con cascada: borrar un negocio (p. ej. al eliminar la cuenta) borra su historial.
    businessId: businessId(),
    staffId: uuid("staff_id").notNull(),
    serviceId: uuid("service_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: bookingStatus("status").notNull().default("confirmed"),
    /** Precio y adelanto congelados al reservar: cambiar el servicio no altera citas pasadas. */
    priceCents: integer("price_cents").notNull(),
    depositCents: integer("deposit_cents").notNull().default(0),
    depositPaid: boolean("deposit_paid").notNull().default(false),
    notes: text("notes"),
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
