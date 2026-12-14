#!/bin/sh
set -eu
psql -v ON_ERROR_STOP=1 --username postgres --dbname kastin <<'SQL'
\getenv app_password APP_PASSWORD
CREATE ROLE kastin LOGIN PASSWORD :'app_password';
ALTER DATABASE kastin OWNER TO kastin;
SQL
