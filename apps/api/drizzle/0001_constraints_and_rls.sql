-- Migración escrita a mano: lo que Drizzle no modela directamente.

-- 1) Nunca dos citas superpuestas para el mismo profesional.
--    La base de datos lo garantiza aunque dos clientes confirmen en el mismo
--    milisegundo: la segunda inserción falla con SQLSTATE 23P01 y la API responde 409.
--    Las citas canceladas o con ausencia liberan el horario.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist (
    "staff_id" WITH =,
    tstzrange("starts_at", "ends_at", '[)') WITH &&
  )
  WHERE ("status" IN ('pending_deposit', 'confirmed', 'completed'));
--> statement-breakpoint

-- 2) Row Level Security: cada fila solo es visible para el negocio activo,
--    fijado por transacción con set_config('app.business_id', ..., true).
--    Ojo: los superusuarios ignoran RLS. En producción la API debe conectarse
--    con un rol sin SUPERUSER ni BYPASSRLS.
--    `businesses` queda fuera: es el directorio público de negocios por slug.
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
