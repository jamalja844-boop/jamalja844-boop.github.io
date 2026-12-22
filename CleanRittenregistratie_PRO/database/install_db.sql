-- CLEAN RITTENREGISTRATIE PRO - eigen database aanmaken (handmatige installatie).
-- Uitvoeren als PostgreSQL-beheerder:  psql -U postgres -v pw="'kies-een-sterk-wachtwoord'" -f database/install_db.sql
-- Daarna: zet het wachtwoord in backend/.env en voer  python -m app.manage init-db  uit
-- (of laad database/schema.sql: psql -U clean_ritten -d clean_ritten -f database/schema.sql).
CREATE ROLE clean_ritten WITH LOGIN PASSWORD :pw;
CREATE DATABASE clean_ritten OWNER clean_ritten ENCODING 'UTF8' TEMPLATE template0;
