#!/bin/bash
#
# Install (or remove) the nightly database backup job on THIS machine (PP-35).
#
#   ./scripts/install_db_backup.sh --status      # installed? loaded? newest copy?
#   ./scripts/install_db_backup.sh               # install it (a hand-run step)
#   ./scripts/install_db_backup.sh --uninstall   # remove it
#   ./scripts/install_db_backup.sh --print-plist # show the launch file, install nothing
#
# The job is a launchd agent labelled <launchdPrefix>.db-backup that runs
# `npm run db-backup` every night at 2:45 AM (the machine's own time zone, set
# to Mountain on the Mini). The launch file names Doppler, never a password.

set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LAUNCHD_PATH="/opt/homebrew/opt/libpq/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$HOME/.local/bin"
HOUR=2
MINUTE=45
# shellcheck source=lib/launchd_reload.sh
source "$REPO/scripts/lib/launchd_reload.sh"

# Read straight from the JSON: the committed scripts/project_config.mjs does not
# know every key the config now holds (manifestVersion), and this job needs only three.
config_value() {
  PATH="$LAUNCHD_PATH" node -e 'const v=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))[process.argv[2]];process.stdout.write(String(v).replace(/^~(?=\/)/,process.env.HOME))' "$REPO/spirality.project.json" "$1"
}
PREFIX="$(config_value launchdPrefix)"
LOG_DIR="$(config_value logDir)"
SLUG="$(config_value productSlug)"
LABEL="$PREFIX.db-backup"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$LOG_DIR/$SLUG-db-backup.log"
BACKUP_DIR="${PRESSPLAY_BACKUP_DIR:-$HOME/pressplay-backups}"

plist_body() {
  local npm
  npm="$(PATH="$LAUNCHD_PATH" command -v npm || echo npm)"
  cat <<PLIST_BODY
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>$LABEL</string>
    <key>ProgramArguments</key>
    <array>
        <string>$npm</string>
        <string>run</string>
        <string>--silent</string>
        <string>db-backup</string>
    </array>
    <key>WorkingDirectory</key>
    <string>$REPO</string>
    <key>StartCalendarInterval</key>
    <dict>
        <key>Hour</key>
        <integer>$HOUR</integer>
        <key>Minute</key>
        <integer>$MINUTE</integer>
    </dict>
    <key>EnvironmentVariables</key>
    <dict>
        <key>PATH</key>
        <string>$LAUNCHD_PATH</string>
        <key>HOME</key>
        <string>$HOME</string>
    </dict>
    <key>StandardOutPath</key>
    <string>$LOG</string>
    <key>StandardErrorPath</key>
    <string>$LOG</string>
</dict>
</plist>
PLIST_BODY
}

case "${1:-install}" in
  --print-plist)
    plist_body ;;
  --status)
    if [ -f "$PLIST" ]; then echo "schedule: INSTALLED at $PLIST"; else echo "schedule: not installed on this machine"; fi
    if [ -n "$(loaded_line "$LABEL")" ]; then echo "loaded:   yes ($LABEL)"; else echo "loaded:   no"; fi
    echo "log:      $LOG"
    newest="$(ls -1 "$BACKUP_DIR"/pressplay-????-??-??.sql.gz 2>/dev/null | sort | tail -n 1 || true)"
    if [ -n "$newest" ]; then echo "newest:   $newest"; else echo "newest:   (no copy yet in $BACKUP_DIR)"; fi ;;
  --uninstall)
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "removed $LABEL" ;;
  install)
    command -v node >/dev/null || { echo "node not found" >&2; exit 1; }
    (PATH="$LAUNCHD_PATH" command -v pg_dump >/dev/null) || { echo "pg_dump not found on launchd's PATH ($LAUNCHD_PATH): run 'brew install libpq' first." >&2; exit 1; }
    mkdir -p "$LOG_DIR" "$(dirname "$PLIST")"
    plist_body > "$PLIST"
    # The job runs under Doppler (project pressplay) through the npm script.
    reload_job "$LABEL" "$PLIST" && echo "installed $LABEL: nightly at $HOUR:$(printf %02d $MINUTE)" ;;
  *)
    echo "usage: $0 [--status|--uninstall|--print-plist]" >&2; exit 2 ;;
esac
