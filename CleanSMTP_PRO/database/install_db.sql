-- CLEAN SMTP PRO - eigen database aanmaken (handmatige installatie).
-- Uitvoeren als PostgreSQL-beheerder:  psql -U postgres -v pw="'kies-een-sterk-wachtwoord'" -f database/install_db.sql
-- Daarna: zet het wachtwoord in backend/.env en voer  python -m app.manage init-db  uit
-- (of laad database/schema.sql: psql -U clean_smtp -d clean_smtp -f database/schema.sql).
CREATE ROLE clean_smtp WITH LOGIN PASSWORD :pw;
CREATE DATABASE clean_smtp OWNER clean_smtp ENCODING 'UTF8' TEMPLATE template0;
