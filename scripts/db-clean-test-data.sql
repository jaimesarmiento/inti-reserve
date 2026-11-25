-- Deletes the data left behind by tests (API integration tests and e2e tests
-- against the real API) in a LOCAL database. Never run it in production.
--
--   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" postgres://inti:inti@localhost:5432/inti_reserve -f scripts/db-clean-test-data.sql
--
-- Deleting a business cascades to its team, services, customers and bookings.

DELETE FROM businesses WHERE slug LIKE 'test-%' OR slug LIKE 'e2e-%';
DELETE FROM users WHERE email LIKE '%@inti-reserve.test';
