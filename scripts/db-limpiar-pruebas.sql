-- Borra los datos que dejan los tests (integración de la API y e2e contra la
-- API real) en una base LOCAL. Nunca ejecutar en producción.
--
--   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" postgres://inti:inti@localhost:5432/inti_reserve -f scripts/db-limpiar-pruebas.sql
--
-- Borrar el negocio borra en cascada su equipo, servicios, clientes y citas.

DELETE FROM businesses WHERE slug LIKE 'test-%' OR slug LIKE 'e2e-%';
DELETE FROM users WHERE email LIKE '%@inti-reserve.test';
