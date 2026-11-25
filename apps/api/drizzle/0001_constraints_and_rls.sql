-- Hand-written migration: what Drizzle does not model directly.

-- 1) Never two overlapping bookings for the same staff member.
--    The database guarantees it even if two customers confirm in the same
--    millisecond: the second insert fails with SQLSTATE 23P01 and the API answers 409.
--    Cancelled and no-show bookings free the slot.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist (
    "staff_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  )
  WHERE ("status" IN ('pending_deposit', 'confirmed', 'completed'));
--> statement-breakpoint

-- 2) Row Level Security: each row is only visible to the active business,
--    set per transaction with set_config('app.business_id', ..., true).
--    Note: superusers bypass RLS. In production the API must connect with a
--    role without SUPERUSER or BYPASSRLS.
--    `businesses` is excluded: it is the public directory of businesses by slug.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['staff', 'services', 'staff_services', 'working_hours', 'time_off', 'customers', 'bookings']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING (business_id = nullif(current_setting(''app.business_id'', true), '''')::uuid)
         WITH CHECK (business_id = nullif(current_setting(''app.business_id'', true), '''')::uuid)',
      t
    );
  END LOOP;
END
$$;
