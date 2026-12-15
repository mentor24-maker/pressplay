#!/bin/bash
#
# Copy PressPlay's hosted database to a dated file on this machine (PP-35).
#
#   npm run db-backup        # run under Doppler (project pressplay)
#
# Writes ~/pressplay-backups/pressplay-YYYY-MM-DD.sql.gz and keeps the newest
# 14. The dump goes to a ".partial" file first and is renamed only once it
# checks out, so a failed run never leaves a half file counted as the newest.
# The database password (SUPABASE_DB_PASSWORD) comes from Doppler's
# environment; it is passed to pg_dump as PGPASSWORD, never on a command line,
# and never printed.
#
# Optional, from the same environment:
#   SUPABASE_DB_HOST  default db.<project ref>.supabase.co. The free plan's
#                     direct address answers over IPv6 only; if this Mac has
#                     no IPv6, put the "Session pooler" host here.
#   SUPABASE_DB_USER  default postgres (the pooler wants postgres.<ref>)
#   SUPABASE_DB_PORT  default 5432
#   PRESSPLAY_BACKUP_DIR  default ~/pressplay-backups

set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="/opt/homebrew/opt/libpq/bin:/usr/local/opt/libpq/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
BACKUP_DIR="${PRESSPLAY_BACKUP_DIR:-$HOME/pressplay-backups}"
KEEP=14

fail() { echo "db-backup FAILED: $1" >&2; exit 1; }

command -v pg_dump >/dev/null || fail "pg_dump is not installed (run: brew install libpq)."
[ -n "${SUPABASE_DB_PASSWORD:-}" ] || fail "SUPABASE_DB_PASSWORD is not set (it belongs in Doppler, project pressplay)."

HOST="${SUPABASE_DB_HOST:-}"
if [ -z "$HOST" ]; then
  REF="$(printf '%s' "${NEXT_PUBLIC_SUPABASE_URL:-}" | sed -n 's#^https://\([a-z0-9]*\)\.supabase\.co.*#\1#p')"
  [ -n "$REF" ] || fail "cannot work out the database address: NEXT_PUBLIC_SUPABASE_URL is not set or not a supabase.co address."
  HOST="db.$REF.supabase.co"
fi
export PGPASSWORD="$SUPABASE_DB_PASSWORD"

mkdir -p "$BACKUP_DIR"
DAY="$(TZ=America/Denver date +%Y-%m-%d)"
FINAL="$BACKUP_DIR/pressplay-$DAY.sql.gz"
PART="$BACKUP_DIR/.pressplay-$DAY.sql.gz.partial"
ERR="$(mktemp)"
trap 'rm -f "$PART" "$ERR"' EXIT

# One plain line from pg_dump's complaint, with the password scrubbed.
why() { local line; line="$(head -n 1 "$ERR")"; printf '%s' "${line//"$SUPABASE_DB_PASSWORD"/***}"; }

# Public (the game's tables) and auth (the players' sign-ins).
if ! pg_dump --host="$HOST" --port="${SUPABASE_DB_PORT:-5432}" --username="${SUPABASE_DB_USER:-postgres}" \
     --dbname=postgres --no-owner --no-privileges --schema=public --schema=auth 2>"$ERR" | gzip >"$PART"; then
  fail "pg_dump did not finish: $(why)"
fi

# Is the file whole?
[ -s "$PART" ] || fail "the dump file is empty."
gzip -t "$PART" 2>/dev/null || fail "the dump file is not a complete gzip file."
gzip -dc "$PART" | tail -n 5 | grep -q 'PostgreSQL database dump complete' || fail "the dump does not end with its closing line."
TABLES="$(sed -n 's/^create table if not exists \([a-z_]*\).*/\1/p' "$REPO/supabase/schema.sql")"
[ -n "$TABLES" ] || fail "found no tables in supabase/schema.sql."
DUMP_TABLES="$(gzip -dc "$PART" | sed -n 's/^CREATE TABLE public\.\([a-z_]*\).*/\1/p')"
for t in $TABLES; do
  grep -qx "$t" <<<"$DUMP_TABLES" || fail "the dump does not name the table $t."
done

mv "$PART" "$FINAL"

# Keep the newest $KEEP.
ls -1 "$BACKUP_DIR"/pressplay-????-??-??.sql.gz | sort -r | tail -n +"$((KEEP + 1))" | while read -r old; do rm -f "$old"; done

echo "db-backup ok: $FINAL ($(wc -c <"$FINAL" | tr -d ' ') bytes, $(wc -w <<<"$TABLES" | tr -d ' ') tables)"
