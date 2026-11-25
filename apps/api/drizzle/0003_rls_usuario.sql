-- Right after sign-in we do not know yet which business the user belongs to,
-- and RLS (migration 0001) only exposes rows of the active business. This
-- policy additionally allows READING the user's own `staff` rows, set per
-- transaction with set_config('app.user_id', ..., true).
--
-- Permissive policies are OR-ed: with app.business_id you see the active
-- business's team; with app.user_id, only your own memberships.
-- It does not allow writes.
CREATE POLICY staff_own_membership ON staff
  FOR SELECT
  USING (user_id IS NOT NULL AND user_id = nullif(current_setting('app.user_id', true), ''));
