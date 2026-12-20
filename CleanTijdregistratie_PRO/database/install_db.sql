-- CLEAN TIJDREGISTRATIE PRO - eigen database aanmaken (handmatige installatie).
-- Uitvoeren als PostgreSQL-beheerder:  psql -U postgres -v pw="'kies-een-sterk-wachtwoord'" -f database/install_db.sql
-- Daarna: zet het wachtwoord in backend/.env en voer  python -m app.manage init-db  uit
-- (of laad database/schema.sql: psql -U clean_tijd -d clean_tijd -f database/schema.sql).
CREATE ROLE clean_tijd WITH LOGIN PASSWORD :pw;
CREATE DATABASE clean_tijd OWNER clean_tijd ENCODING 'UTF8' TEMPLATE template0;
