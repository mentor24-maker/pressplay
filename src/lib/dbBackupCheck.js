// The nightly database backup's check (PP-35): is the newest copy there, fresh
// and not suspiciously small? Pure, so the tests need no folder. The runner,
// scripts/db_backup_check.mjs, lists the backup folder and calls this.

export const MAX_AGE_HOURS = 36;
const FILE = /^pressplay-(\d{4}-\d{2}-\d{2})\.sql\.gz$/;

/**
 * files: [{ name, mtimeMs, size }] straight from the backup folder (anything
 * not named pressplay-YYYY-MM-DD.sql.gz is ignored, so a half-written
 * ".partial" file is never the newest copy). now: ms since the epoch.
 * Returns { ok, message }: one plain line either way.
 */
export function checkBackups(files, now) {
  const copies = files
    .filter((f) => FILE.test(f.name))
    .sort((a, b) => (a.name < b.name ? 1 : -1)); // newest name first
  if (copies.length === 0) return { ok: false, message: "No database backup found: there is no pressplay-YYYY-MM-DD.sql.gz file." };

  const [newest, previous] = copies;
  const ageHours = (now - newest.mtimeMs) / 36e5;
  if (ageHours > MAX_AGE_HOURS) {
    return { ok: false, message: `The newest database backup (${newest.name}) is ${Math.floor(ageHours)} hours old; it should be under ${MAX_AGE_HOURS}.` };
  }
  if (!(newest.size > 0)) return { ok: false, message: `The newest database backup (${newest.name}) is empty.` };
  if (previous && newest.size < previous.size / 2) {
    return { ok: false, message: `The newest database backup (${newest.name}, ${newest.size} bytes) is less than half the size of the one before (${previous.name}, ${previous.size} bytes).` };
  }
  return { ok: true, message: `Database backup ok: ${newest.name}, ${newest.size} bytes, ${Math.floor(ageHours)} hours old.` };
}
