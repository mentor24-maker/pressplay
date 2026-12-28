#!/usr/bin/env node
// Is last night's database backup there, fresh and not shrunken? (PP-35)
// Prints one line; exits 1 when it is not. Spirality runs it as the
// `db-backup` application check (spirality.project.json) and posts a failure.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { checkBackups, LAST_RUN_FILE } from '../src/lib/dbBackupCheck.js';

const dir = process.env.PRESSPLAY_BACKUP_DIR || join(homedir(), 'pressplay-backups');
let files = [];
try {
  files = readdirSync(dir).map((name) => {
    const s = statSync(join(dir, name));
    return { name, mtimeMs: s.mtimeMs, size: s.size };
  });
} catch (err) {
  if (err.code !== 'ENOENT') {
    console.log(`Cannot read the backup folder ${dir}: ${err.code || err.message}`);
    process.exit(1);
  }
}
// The script's record of its last run (PP-119); absent before the first run.
let lastRun;
try {
  lastRun = JSON.parse(readFileSync(join(dir, LAST_RUN_FILE), 'utf8'));
} catch (err) {
  if (err.code !== 'ENOENT') lastRun = { unreadable: err instanceof SyntaxError ? 'it is not valid JSON' : err.code || err.message };
}
const { ok, message } = checkBackups(files, Date.now(), lastRun);
console.log(message);
process.exit(ok ? 0 : 1);
