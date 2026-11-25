-- Initial setup of the local Inti Reserve database.
-- Run once as a superuser (postgres). Idempotent.
--
-- The `inti` role is NOT a superuser, so Row Level Security really applies
-- (tables use FORCE ROW LEVEL SECURITY, which also binds the table owner).

SELECT 'CREATE ROLE inti LOGIN PASSWORD ''inti'''
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'inti')
\gexec

SELECT 'CREATE DATABASE inti_reserve OWNER inti'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'inti_reserve')
\gexec

\c inti_reserve
CREATE EXTENSION IF NOT EXISTS btree_gist;
GRANT ALL ON SCHEMA public TO inti;
