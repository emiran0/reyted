#!/usr/bin/env bash
# Regenerates db/schema.sql from a freshly migrated database.
#
# CLAUDE.md calls schema.sql the data model; db/migrations/*.sql is what
# actually runs. Generating one from the other means they cannot drift — read
# schema.sql, edit migrations.
set -euo pipefail

CONTAINER="${REYTED_PG_CONTAINER:-reyted-postgres}"
DB="${REYTED_SCHEMA_DUMP_DB:-reyted_schema_dump}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/db/schema.sql"

if ! docker ps --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  echo "Postgres container '$CONTAINER' is not running. Try: pnpm db:up" >&2
  exit 1
fi

docker exec "$CONTAINER" psql -U reyted -d postgres -q \
  -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" -c "CREATE DATABASE $DB" >/dev/null

for file in "$ROOT"/db/migrations/*.sql; do
  docker exec -i "$CONTAINER" psql -U reyted -d "$DB" -q -v ON_ERROR_STOP=1 < "$file" >/dev/null
done

{
  echo "-- reyted — current data model. GENERATED, do not edit."
  echo "-- Source: db/migrations/*.sql · Regenerate: pnpm db:dump-schema"
  echo
  docker exec "$CONTAINER" pg_dump -U reyted -d "$DB" --schema-only --no-owner --no-privileges
} > "$OUT"

docker exec "$CONTAINER" psql -U reyted -d postgres -q \
  -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" >/dev/null

echo "wrote db/schema.sql"
