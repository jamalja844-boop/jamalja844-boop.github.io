-- @@NAME@@ - eigen database aanmaken (handmatige installatie).
-- Uitvoeren als PostgreSQL-beheerder:  psql -U postgres -v pw="'kies-een-sterk-wachtwoord'" -f database/install_db.sql
-- Daarna: zet het wachtwoord in backend/.env en voer  python -m app.manage init-db  uit
-- (of laad database/schema.sql: psql -U @@DB@@ -d @@DB@@ -f database/schema.sql).
CREATE ROLE @@DB@@ WITH LOGIN PASSWORD :pw;
CREATE DATABASE @@DB@@ OWNER @@DB@@ ENCODING 'UTF8' TEMPLATE template0;
