#!/usr/bin/env node
// Is last night's database backup there, fresh and not shrunken? (PP-35)
// Prints one line; exits 1 when it is not. Spirality runs it as the
// `db-backup` application check (spirality.project.json) and posts a failure.
import { readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { checkBackups } from '../src/lib/dbBackupCheck.js';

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
const { ok, message } = checkBackups(files, Date.now());
console.log(message);
process.exit(ok ? 0 : 1);
