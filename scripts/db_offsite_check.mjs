#!/usr/bin/env node
// Is there a good, fresh, encrypted off-Mini copy? (PP-125)
// Prints one line; exits 1 when there is not. Spirality runs it hourly as the
// `db-offsite` application check (spirality.project.json) and raises an alarm.
// Reads only offsite-last-run.json in the backup folder; no key, no network.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { checkOffsite, RECORD_FILE } from '../src/lib/dbOffsite.js';

const dir = process.env.PRESSPLAY_BACKUP_DIR || join(homedir(), 'pressplay-backups');
let record;
try {
  record = JSON.parse(readFileSync(join(dir, RECORD_FILE), 'utf8'));
} catch (err) {
  if (err.code !== 'ENOENT') record = { unreadable: err instanceof SyntaxError ? 'it is not valid JSON' : err.code || err.message };
}
const { ok, message } = checkOffsite(record, Date.now());
console.log(message);
process.exit(ok ? 0 : 1);
