CREATE TYPE "public"."deposit_policy" AS ENUM('always', 'new_or_no_show', 'never');--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "deposit_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "deposit_policy" "deposit_policy" DEFAULT 'always' NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "deposit_hold_min" integer DEFAULT 120 NOT NULL;