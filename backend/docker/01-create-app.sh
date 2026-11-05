#!/bin/sh
set -eu
# Only used by PostgreSQL's entrypoint on a NEW named volume.
# psql getenv keeps passwords out of shell command arguments and script output.
psql --username postgres --dbname "$POSTGRES_DB" --set ON_ERROR_STOP=1 <<'SQL'
\getenv app_user GENESIS_DB_USER
\getenv app_password GENESIS_DB_PASSWORD
\getenv app_db POSTGRES_DB
CREATE ROLE :"app_user" LOGIN PASSWORD :'app_password';
ALTER DATABASE :"app_db" OWNER TO :"app_user";
GRANT ALL ON SCHEMA public TO :"app_user";
SQL
