#!/usr/bin/env node
// The encrypted off-Mini copy of the nightly database backup (PP-125).
//
//   node scripts/db_offsite.mjs upload <pressplay-YYYY-MM-DD.sql.gz>   (db_backup.sh runs this)
//   npm run db-offsite:fetch [-- YYYY-MM-DD]    # bring a night's copy back, decrypted
//
// Runs under Doppler (project pressplay) so PRESSPLAY_BACKUP_KEY is in the
// environment. The key is never printed and never on a command line.
// `upload` leaves offsite-last-run.json in the backup folder on every run; the
// hourly `db-offsite:check` reads it. A failure here never touches the copy on
// the Mini or its own last-run.json.
//
// Optional environment:
//   PRESSPLAY_BACKUP_DIR  the backup folder (default ~/pressplay-backups)
//   PRESSPLAY_FETCH_DIR   where `fetch` writes (default ~/pressplay-restore, mode 700)
//   PRESSPLAY_GH          the gh to run (default: the first on the path; the tests use a stand-in)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchOffsite, nextRecord, offsiteRepoOf, OffsiteError, RECORD_FILE, uploadOffsite } from '../src/lib/dbOffsite.js';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const backupDir = process.env.PRESSPLAY_BACKUP_DIR || join(homedir(), 'pressplay-backups');
const secret = process.env.PRESSPLAY_BACKUP_KEY || '';
const ghBin = process.env.PRESSPLAY_GH || 'gh';
process.env.PATH = `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH}`;

// Each gh call gets a time limit, so a stalled connection fails the step
// instead of holding the nightly run (and the next night's) open.
const GH_TIMEOUT_MS = Number(process.env.PRESSPLAY_GH_TIMEOUT_MS) || 10 * 60 * 1000;

const gh = (args) => {
  const r = spawnSync(ghBin, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: GH_TIMEOUT_MS, killSignal: 'SIGKILL' });
  if (r.error && r.error.code === 'ETIMEDOUT') return { status: 124, stdout: '', stderr: `gh took longer than ${Math.round(GH_TIMEOUT_MS / 1000)} seconds and was stopped` };
  if (r.error) return { status: 127, stdout: '', stderr: `gh could not run: ${r.error.code || r.error.message}` };
  return { status: r.status ?? 1, stdout: r.stdout, stderr: r.stderr };
};

const clean = (text) => String(text).split(secret || '\u0000').join('***').replace(/\s+/g, ' ').trim();

function repoName() {
  const cfg = JSON.parse(readFileSync(join(REPO_ROOT, 'spirality.project.json'), 'utf8'));
  return offsiteRepoOf(cfg.githubRepo);
}

function readRecord() {
  try { return JSON.parse(readFileSync(join(backupDir, RECORD_FILE), 'utf8')); } catch { return undefined; }
}

function writeRecord(entry) {
  const rec = nextRecord(readRecord(), { ...entry, at: new Date().toISOString() });
  mkdirSync(backupDir, { recursive: true });
  const tmp = join(backupDir, `.${RECORD_FILE}.tmp`);
  try {
    writeFileSync(tmp, `${JSON.stringify(rec)}\n`);
    renameSync(tmp, join(backupDir, RECORD_FILE));
  } catch (err) {
    // A run that cannot save its record must not leave an older "ok" standing.
    rmSync(join(backupDir, RECORD_FILE), { force: true });
    throw new OffsiteError(`the run's record (${join(backupDir, RECORD_FILE)}) could not be saved: ${err.code || err.message}`);
  }
}

function upload(file) {
  const copy = file ? basename(file) : '';
  try {
    if (!file) throw new OffsiteError('no backup file was named.');
    if (!existsSync(file)) throw new OffsiteError(`the backup file ${file} is not there.`);
    // First say "did not finish", so a run that dies part-way never leaves yesterday's ok.
    writeRecord({ ok: false, reason: 'the run started and did not finish', copy });
    const repo = repoName();
    const done = uploadOffsite({ gh, repo, secret, copyPath: file });
    writeRecord({ ok: true, reason: '', copy });
    console.log(`db-offsite ok: ${copy} sent to ${repo} as ${done.asset} (${done.bytes} bytes encrypted), read back and matched; kept the newest 14, removed ${done.removed.length}.`);
  } catch (err) {
    const why = clean(err instanceof OffsiteError ? err.message : `unexpected: ${err.message}`);
    try { writeRecord({ ok: false, reason: why, copy }); } catch (e) { console.error(`db-offsite: ${clean(e.message)}`); }
    console.error(`db-offsite FAILED: ${why} The copy on this Mini is untouched.`);
    process.exit(1);
  }
}

function fetchBack(day) {
  try {
    const out = process.env.PRESSPLAY_FETCH_DIR || join(homedir(), 'pressplay-restore');
    const { file, tag } = fetchOffsite({ gh, repo: repoName(), secret, day, outDir: out });
    console.log(`db-offsite fetched ${tag} into ${file}`);
    console.log(`Check it restores: npm run db-restore:check -- ${file}`);
  } catch (err) {
    console.error(`db-offsite fetch FAILED: ${clean(err instanceof OffsiteError ? err.message : `unexpected: ${err.message}`)}`);
    process.exit(1);
  }
}

const [mode, arg] = process.argv.slice(2);
if (mode === 'upload') upload(arg);
else if (mode === 'fetch') fetchBack(arg);
else {
  console.error('usage: db_offsite.mjs upload <pressplay-YYYY-MM-DD.sql.gz> | fetch [YYYY-MM-DD]');
  process.exit(2);
}
