#!/bin/sh
# Eenmalig bij de eerste start: per app een eigen database en gebruiker, zodat apps niet bij elkaars gegevens kunnen.
set -e
maak() {
  psql -v ON_ERROR_STOP=1 -U postgres -v pw="$2" <<SQL
CREATE ROLE $1 LOGIN PASSWORD :'pw';
CREATE DATABASE $1 OWNER $1;
REVOKE CONNECT ON DATABASE $1 FROM PUBLIC;
SQL
}
maak cleanoffice "$OFFICE_DB_PASSWORD"
maak clean_tijd "$TIJD_DB_PASSWORD"
maak clean_ritten "$RITTEN_DB_PASSWORD"
maak clean_smtp "$SMTP_DB_PASSWORD"
