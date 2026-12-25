#!/usr/bin/env bash
# Runs the migrations + database tests against a throwaway local Postgres. Never point this at production.
# Usage: npm run test:db   (needs a PostgreSQL 15+ install; run as a non-root user)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BIN="${PGBIN:-$(pg_config --bindir 2>/dev/null || ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"
TMP="$(mktemp -d)"
trap '"$BIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
"$BIN/initdb" -D "$TMP/data" -U postgres -A trust >/dev/null
"$BIN/pg_ctl" -D "$TMP/data" -o "-k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null
export PGOPTIONS="-c client_min_messages=warning"
run() { psql -X -q -v ON_ERROR_STOP=1 -h "$TMP" -U postgres -d postgres -f "$1" >/dev/null; }
run "$HERE/shim.sql"
for f in "$HERE"/../migrations/*.sql; do
  [[ "$(basename "$f")" == 0007* ]] && [[ -f "$HERE/legacy_seed.sql" ]] && run "$HERE/legacy_seed.sql"
  run "$f"
done
for f in "$HERE"/../migrations/000[789]*.sql "$HERE"/../migrations/0010*.sql; do [[ -f "$f" ]] && run "$f"; done  # must be safe to re-run
psql -X -q -v ON_ERROR_STOP=1 -h "$TMP" -U postgres -d postgres -f "$HERE/integrity.test.sql"
