-- Configuración inicial de la base local de Inti Reserve.
-- Ejecutar una vez como superusuario (postgres). Es idempotente.
--
-- El rol `inti` NO es superusuario: así Row Level Security se aplica de verdad
-- (las tablas usan FORCE ROW LEVEL SECURITY, que también obliga al dueño).

SELECT 'CREATE ROLE inti LOGIN PASSWORD ''inti'''
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'inti')
\gexec

SELECT 'CREATE DATABASE inti_reserve OWNER inti'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'inti_reserve')
\gexec

\c inti_reserve
CREATE EXTENSION IF NOT EXISTS btree_gist;
GRANT ALL ON SCHEMA public TO inti;
