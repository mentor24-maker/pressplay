#!/bin/bash
#
# Copy PressPlay's hosted database to a dated file on this machine (PP-35).
#
#   npm run db-backup        # run under Doppler (project pressplay)
#
# Writes ~/pressplay-backups/pressplay-YYYY-MM-DD.sql.gz and keeps the newest
# 14. The dump goes to a ".partial" file first and is renamed only once it is
# whole (not empty, a valid gzip, ends with its closing line, names at least
# one of our tables), so a failed run never leaves a half file counted as the
# newest. A whole copy that lacks some of the schema file's tables (SQL merged
# but not yet run on the live database) IS kept, and the run still exits
# non-zero naming the tables (PP-119).
#
# After the copy is in place it is encrypted and sent off the Mini
# (scripts/db_offsite.mjs, PP-125); PRESSPLAY_BACKUP_KEY comes from Doppler too.
#
# Every run, good or failed, writes last-run.json in the backup folder
# ({ ok, at, reason, copy }, never the password); the backup check reads it.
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
#   PRESSPLAY_PG_DUMP     the pg_dump to run (default: the first on the path);
#                         the tests point it at a stand-in

set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PATH="/opt/homebrew/opt/libpq/bin:/usr/local/opt/libpq/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
BACKUP_DIR="${PRESSPLAY_BACKUP_DIR:-$HOME/pressplay-backups}"
KEEP=14

PG_DUMP="${PRESSPLAY_PG_DUMP:-pg_dump}"
OFFSITE="${PRESSPLAY_OFFSITE_SCRIPT:-$REPO/scripts/db_offsite.mjs}"  # the tests point it at a stand-in
KEPT=""   # the dated file name once a whole copy is in place
RECORDED=0  # 1 once this run has written its final record

# last-run.json: written whole or not at all (temporary file, then rename).
# Never holds the password. A write that fails is said out loud and returns
# non-zero; the old record is removed so an earlier "ok" cannot stand in for
# this run (a run that cannot save its record must not look fine).
record() { # ok(true|false) reason
  local reason="$2"
  [ -z "${SUPABASE_DB_PASSWORD:-}" ] || reason="${reason//"$SUPABASE_DB_PASSWORD"/***}"
  reason="$(printf '%s' "$reason" | tr -d '\000-\037' | sed 's/\\/\\\\/g; s/"/\\"/g')"
  if mkdir -p "$BACKUP_DIR" \
     && printf '{ "ok": %s, "at": "%s", "reason": "%s", "copy": "%s" }\n' \
          "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$reason" "$KEPT" >"$BACKUP_DIR/.last-run.json.tmp" \
     && mv "$BACKUP_DIR/.last-run.json.tmp" "$BACKUP_DIR/last-run.json"; then
    return 0
  fi
  rm -f "$BACKUP_DIR/last-run.json" 2>/dev/null || true
  echo "db-backup FAILED: the run's record ($BACKUP_DIR/last-run.json) could not be saved." >&2
  return 1
}

fail() {
  RECORDED=1
  record false "$1" || true
  echo "db-backup FAILED: $1" >&2
  exit 1
}

# Any other way out with a non-zero status (a failed mkdir, rename or prune
# under set -e) still leaves a failed record, and the temporary files go.
finish() {
  local code=$?
  rm -f "${PART:-}" "${ERR:-}"
  if [ "$code" -ne 0 ] && [ "$RECORDED" -eq 0 ]; then
    RECORDED=1
    record false "the run stopped unexpectedly (exit status $code)" || true
    echo "db-backup FAILED: the run stopped unexpectedly (exit status $code)." >&2
  fi
}
trap finish EXIT

command -v "$PG_DUMP" >/dev/null || fail "pg_dump is not installed (run: brew install libpq)."
[ -n "${SUPABASE_DB_PASSWORD:-}" ] || fail "SUPABASE_DB_PASSWORD is not set (it belongs in Doppler, project pressplay)."

HOST="${SUPABASE_DB_HOST:-}"
if [ -z "$HOST" ]; then
  REF="$(printf '%s' "${NEXT_PUBLIC_SUPABASE_URL:-}" | sed -n 's#^https://\([a-z0-9]*\)\.supabase\.co.*#\1#p')"
  [ -n "$REF" ] || fail "cannot work out the database address: NEXT_PUBLIC_SUPABASE_URL is not set or not a supabase.co address."
  HOST="db.$REF.supabase.co"
fi
export PGPASSWORD="$SUPABASE_DB_PASSWORD"

# Replace the last run's record with "did not finish" now, so a run that dies
# part-way never leaves yesterday's "ok" standing. If even that cannot be
# written, stop and say so.
record false "the run started and did not finish" || { RECORDED=1; exit 1; }

mkdir -p "$BACKUP_DIR"
DAY="$(TZ=America/Denver date +%Y-%m-%d)"
FINAL="$BACKUP_DIR/pressplay-$DAY.sql.gz"
PART="$BACKUP_DIR/.pressplay-$DAY.sql.gz.partial"
ERR="$(mktemp)"

# One plain line from pg_dump's complaint, with the password scrubbed.
why() { local line; line="$(head -n 1 "$ERR")"; printf '%s' "${line//"$SUPABASE_DB_PASSWORD"/***}"; }

# Public (the game's tables) and auth (the players' sign-ins).
if ! "$PG_DUMP" --host="$HOST" --port="${SUPABASE_DB_PORT:-5432}" --username="${SUPABASE_DB_USER:-postgres}" \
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
MISSING=""; NMISSING=0; NTABLES=0
for t in $TABLES; do
  NTABLES=$((NTABLES + 1))
  if ! grep -qx "$t" <<<"$DUMP_TABLES"; then MISSING="$MISSING $t"; NMISSING=$((NMISSING + 1)); fi
done
# A copy naming none of our tables is not a copy of this database: not kept.
[ "$NMISSING" -lt "$NTABLES" ] || fail "the dump names none of the tables in supabase/schema.sql."

mv "$PART" "$FINAL"
KEPT="pressplay-$DAY.sql.gz"

# Keep the newest $KEEP (a copy with a missing table counts).
ls -1 "$BACKUP_DIR"/pressplay-????-??-??.sql.gz | sort -r | tail -n +"$((KEEP + 1))" | while read -r old; do rm -f "$old"; done

# The local backup's final record is written BEFORE the off-Mini step, so a
# stuck or killed upload can never leave last-run.json saying "did not finish"
# beside a whole copy (PP-125 review). A copy kept despite a missing table is
# recorded as failed, naming the copy, exactly as before.
LOCAL_RC=0
if [ "$NMISSING" -gt 0 ]; then
  WORD="table"; [ "$NMISSING" -eq 1 ] || WORD="tables"
  NAMES="$(printf '%s' "$MISSING" | sed 's/^ //; s/ /, /g')"
  RECORDED=1
  record false "the live database is missing the $WORD $NAMES (its SQL may not have been run); the copy $KEPT was kept." || true
  echo "db-backup FAILED: the live database is missing the $WORD $NAMES (its SQL may not have been run); the copy $KEPT was kept." >&2
  LOCAL_RC=1
else
  RECORDED=1
  record true "" || exit 1
  echo "db-backup ok: $FINAL ($(wc -c <"$FINAL" | tr -d ' ') bytes, $NTABLES tables)"
fi

# Send an encrypted copy off the Mini (PP-125), also for a copy kept despite a
# missing table. It keeps its own record (offsite-last-run.json); its failure is
# said out loud but never changes last-run.json, which reports the local
# backup alone. A failed off-Mini copy still fails the run.
OFFSITE_RC=0
node "$OFFSITE" upload "$FINAL" || OFFSITE_RC=$?

[ "$LOCAL_RC" -eq 0 ] || exit 1
[ "$OFFSITE_RC" -eq 0 ] || exit 1
