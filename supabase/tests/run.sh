#!/usr/bin/env bash
# Rejoue les migrations + le scénario métier sur un PostgreSQL local (base « elife_test »).
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${DB:-elife_test}
dropdb --if-exists "$DB" && createdb "$DB"
for f in tests/00_supabase_mock.sql migrations/*.sql; do
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f"
done
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f tests/01_scenario.sql
