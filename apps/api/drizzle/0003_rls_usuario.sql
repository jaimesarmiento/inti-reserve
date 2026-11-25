-- Al iniciar sesión todavía no sabemos a qué negocio pertenece el usuario, y
-- RLS (migración 0001) solo deja ver filas del negocio activo. Esta política
-- permite, además, LEER las filas de `staff` del propio usuario, fijado por
-- transacción con set_config('app.user_id', ..., true).
--
-- Las políticas permisivas se combinan con OR: con app.business_id se ve el
-- equipo del negocio activo; con app.user_id, solo las membresías propias.
-- No habilita escrituras.
CREATE POLICY staff_own_membership ON staff
  FOR SELECT
  USING (user_id IS NOT NULL AND user_id = nullif(current_setting('app.user_id', true), ''));
