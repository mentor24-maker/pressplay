#!/usr/bin/env node
// Does the newest database backup really restore? (PP-121)
//
//   npm run db-restore:check                 # the newest copy in the backup folder
//   npm run db-restore:check -- <file.sql.gz>
//
// Starts a throwaway Postgres in a private folder, reachable only through a
// local socket inside that folder (no network port at all), loads the copy
// into it, counts the rows of every `public` table and of `auth.users`, and
// compares each with what the copy itself holds. Prints ONE line and exits
// non-zero when it is bad. Never connects to the live database, needs no
// password, and never prints a row: psql's own messages (which can quote
// values) are counted, never shown.
//
// Optional environment:
//   PRESSPLAY_BACKUP_DIR  the backup folder (default ~/pressplay-backups)
//   PRESSPLAY_PG_BIN      the folder holding initdb, pg_ctl and psql
//                         (default: /opt/homebrew/bin, /usr/local/bin, the path)
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { compareCounts, createCopyCounter, failureLine, isStaleRestoreDir, loadFinished, newestCopy, resultLine } from '../src/lib/dbRestoreCheck.js';

// Postgres refuses to start under an unusable locale ("became multithreaded"); every program
// this script starts inherits a valid one.
process.env.LC_ALL = 'en_US.UTF-8';

const TOOLS = ['initdb', 'pg_ctl', 'psql'];
const PRIVATE_BASE = '/tmp'; // short on purpose: a socket path may not be long

let workDir = null;
let started = false;
let pgBin = null;

class Step extends Error {}

function bail(reason) {
  throw new Step(reason);
}

// Stops the temporary database and removes its folder. Synchronous, so it also
// works from a signal handler. Safe to call twice.
function cleanUp() {
  if (!workDir) return;
  const dir = workDir;
  workDir = null;
  if (started && pgBin) {
    spawnSync(join(pgBin, 'pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', '-w', '-s', 'stop'], { stdio: 'ignore', timeout: 30000 });
  }
  started = false;
  rmSync(dir, { recursive: true, force: true });
}

function finish(line, code) {
  try {
    cleanUp();
  } catch (err) {
    console.log(failureLine(`the temporary database could not be removed (${err.code || err.message})`));
    process.exit(1);
  }
  console.log(line);
  process.exit(code);
}

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => finish(failureLine('the check was interrupted.'), 1));
}

// Clears away what an earlier run left behind when it was killed before it could
// clean up (the relay's force-kill, a crash, a power cut): its temporary database
// is stopped and its folder removed. A run still in progress is left alone.
function sweepStale() {
  let names = [];
  try {
    names = readdirSync(PRIVATE_BASE).filter((n) => n.startsWith('pp-restore-'));
  } catch {
    return;
  }
  for (const name of names) {
    const dir = join(PRIVATE_BASE, name);
    try {
      const st = statSync(dir);
      if (!st.isDirectory() || st.uid !== process.getuid()) continue;
      let pid = null;
      try {
        pid = Number.parseInt(readFileSync(join(dir, 'runner.pid'), 'utf8'), 10);
      } catch {}
      let alive = false;
      if (Number.isInteger(pid) && pid > 0) {
        try {
          process.kill(pid, 0);
          alive = true;
        } catch (err) {
          alive = err.code === 'EPERM';
        }
      }
      if (!isStaleRestoreDir({ pid, alive, ageMs: Date.now() - st.mtimeMs })) continue;
      if (existsSync(join(dir, 'data', 'postmaster.pid'))) {
        spawnSync(join(pgBin, 'pg_ctl'), ['-D', join(dir, 'data'), '-m', 'immediate', '-w', '-s', 'stop'], { stdio: 'ignore', timeout: 30000 });
      }
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // one folder that cannot be cleared must not stop today's check
    }
  }
}

function findTools() {
  const dirs = [process.env.PRESSPLAY_PG_BIN, '/opt/homebrew/bin', '/usr/local/bin', ...(process.env.PATH || '').split(delimiter)].filter(Boolean);
  for (const d of dirs) {
    if (TOOLS.every((t) => existsSync(join(d, t)))) return d;
  }
  return null;
}

// The copy's own count of what it holds, read once from the file.
function readCopy(file) {
  return new Promise((resolve, reject) => {
    const counter = createCopyCounter();
    const gunzip = createGunzip();
    const src = createReadStream(file);
    src.on('error', reject);
    gunzip.on('error', () => reject(new Step(`${file.split('/').pop()} is not a complete gzip file.`)));
    src.pipe(gunzip);
    const rl = createInterface({ input: gunzip, crlfDelay: Infinity });
    rl.on('error', () => {}); // readline repeats the gunzip error; the handler above reports it
    rl.on('line', (l) => counter.line(l));
    rl.on('close', () => resolve(counter.result()));
    gunzip.on('error', () => rl.close());
  });
}

// Runs one program, returning its status and standard output. Its messages are
// never passed on: they can quote row values.
function run(cmd, args, input) {
  const r = spawnSync(cmd, args, { input, encoding: 'utf8', timeout: 60000, maxBuffer: 1 << 26 });
  return { status: r.status, out: r.stdout || '', errLines: (r.stderr || '').split('\n').filter((l) => /ERROR/.test(l)).length };
}

function psql(args, input) {
  return run(join(pgBin, 'psql'), ['-X', '-q', '-h', join(workDir), '-U', 'postgres', '-d', 'postgres', ...args], input);
}

const quoteIdent = (s) => `"${s.replace(/"/g, '""')}"`;

// Loads the copy through psql, which reads the file as it is decompressed.
function load(file) {
  return new Promise((resolve, reject) => {
    const args = ['-X', '-q', '-h', workDir, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=0', '-o', '/dev/null'];
    const child = spawn(join(pgBin, 'psql'), args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let errors = 0;
    let tail = '';
    child.stderr.on('data', (d) => {
      const text = tail + d.toString('utf8');
      const lines = text.split('\n');
      tail = lines.pop();
      errors += lines.filter((l) => /ERROR/.test(l)).length;
    });
    // A stuck load must end inside the check's 90-second limit so the alarm is posted.
    const timer = setTimeout(() => child.kill('SIGKILL'), 70000);
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, errors }); });
    const gunzip = createGunzip();
    gunzip.on('error', () => child.stdin.destroy());
    child.stdin.on('error', () => {});
    const src = createReadStream(file);
    src.on('error', (err) => {
      clearTimeout(timer);
      child.kill('SIGKILL');
      reject(new Step(`cannot read ${file.split('/').pop()} (${err.code || err.message}).`));
    });
    src.pipe(gunzip).pipe(child.stdin);
  });
}

async function main() {
  const dir = process.env.PRESSPLAY_BACKUP_DIR || join(homedir(), 'pressplay-backups');
  let file = process.argv[2];
  if (!file) {
    let names = [];
    try {
      names = readdirSync(dir);
    } catch (err) {
      bail(`cannot read the backup folder ${dir} (${err.code || err.message}).`);
    }
    const newest = newestCopy(names);
    if (!newest) bail(`no backup copy found in ${dir}.`);
    file = join(dir, newest);
  }
  const shortName = file.split('/').pop();
  try {
    if (statSync(file).size === 0) bail(`${shortName} is empty.`);
  } catch (err) {
    if (err instanceof Step) throw err;
    bail(`cannot read ${shortName} (${err.code || err.message}).`);
  }

  pgBin = findTools();
  if (!pgBin) bail('Postgres is not installed on this machine (run: brew install postgresql@16).');

  sweepStale();

  // What the copy says it holds (and whether it is whole), before any database exists.
  const copy = await readCopy(file);
  if (copy.cutOff) bail(`${shortName} is cut off: it does not end with the dump's closing line.`);

  // A private folder (mode 0700): only this user can open the socket inside it.
  workDir = mkdtempSync(join(PRIVATE_BASE, 'pp-restore-'));
  writeFileSync(join(workDir, 'runner.pid'), String(process.pid)); // lets a later run tell this one is alive
  const init = run(join(pgBin, 'initdb'), ['-D', join(workDir, 'data'), '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-sync']);
  if (init.status !== 0) bail('the temporary database could not be created (initdb failed).');
  // The socket lives in workDir itself; listen_addresses is empty, so no network port is opened.
  const opts = `-c listen_addresses= -c unix_socket_directories=${workDir} -c unix_socket_permissions=0700 -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c max_connections=10`;
  started = true;
  const start = run(join(pgBin, 'pg_ctl'), ['-D', join(workDir, 'data'), '-o', opts, '-w', '-t', '60', '-s', '-l', join(workDir, 'server.log'), 'start']);
  if (start.status !== 0) {
    started = existsSync(join(workDir, 'data', 'postmaster.pid'));
    bail('the temporary database would not start.');
  }

  // Empty stand-ins for the roles and helpers Supabase supplies, so the copy's access rules can load.
  const prep = [
    ...['anon', 'authenticated', 'service_role', 'authenticator', 'supabase_auth_admin', 'supabase_admin', 'dashboard_user', 'pgbouncer', 'supabase_storage_admin'].map((r) => `create role ${r} nologin;`),
    'create schema if not exists extensions;',
    'create extension if not exists pgcrypto schema extensions;',
    'create extension if not exists "uuid-ossp" schema extensions;',
  ];
  for (const stmt of prep) psql(['-c', stmt]); // best effort: a missing helper only costs a harmless error later

  const loaded = await load(file);
  if (!loadFinished(loaded.code)) bail('the copy could not be loaded (psql stopped).');

  const actual = {};
  for (const name of Object.keys(copy.expected)) {
    const [schema, table] = name.split('.');
    const r = psql(['-At', '-c', `select count(*) from ${quoteIdent(schema)}.${quoteIdent(table)}`]);
    const n = Number.parseInt(r.out.trim(), 10);
    if (r.status === 0 && Number.isInteger(n)) actual[name] = n;
  }
  const result = compareCounts(copy.expected, actual);
  finish(resultLine(shortName, result), result.ok ? 0 : 1);
}

main().then(
  () => {},
  (err) => finish(failureLine(err instanceof Step ? err.message : `the check stopped unexpectedly (${err.code || err.message}).`), 1),
);
