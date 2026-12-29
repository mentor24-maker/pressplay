#!/usr/bin/env node
// Does the live database have everything supabase/schema.sql creates? (PP-114)
//
//   npm run --silent db-schema:check
//   npm run --silent db-schema:check -- --schema scripts/sample/schema-missing-table.txt
//
// Compares the NAMES of tables, columns and functions in the file with those in
// the live database's public schema, then the file's version code with the one
// the file saved live (table schema_mark, PP-124), and prints ONE line (under
// 300 characters). Exit 0: all there. Exit 1: something missing, or the database
// could not be read ("Could not check the live database ...", never "all is
// well"). Spirality runs it hourly as the `db-schema` application check
// (spirality.project.json) and posts the line as an ALARM when it fails.
//
// It only reads: a read-only session, names from the catalogue, never a row of
// player data, and it never runs schema.sql. The sign-in is the one the nightly
// backup uses (SUPABASE_DB_PASSWORD, SUPABASE_DB_HOST, SUPABASE_DB_USER from
// Doppler, project pressplay). The password goes to psql as PGPASSWORD, never
// on a command line, and is never printed. It stops itself after 40 seconds,
// inside the application check's 60-second limit.
//
// The run is `node scripts/spirality.mjs with-doppler node scripts/db_schema_check.mjs`
// (the manifest calls it directly, so npm's banner never becomes the alarm text).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIVE_SQL, checkSchema, couldNotCheck, parseLive, parseSchema } from '../src/lib/schemaCheck.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LIMIT_MS = 40_000;

function finish(ok, message) {
  console.log(message);
  process.exit(ok ? 0 : 1);
}
const stop = (what, secrets) => finish(false, couldNotCheck(what, secrets));

const args = process.argv.slice(2);
const at = args.indexOf('--schema');
if (at >= 0 && !args[at + 1]) finish(false, 'Could not check the live database: --schema needs a file name.');
const file = at >= 0 ? resolve(args[at + 1]) : join(REPO, 'supabase', 'schema.sql');

let sql;
try {
  sql = readFileSync(file, 'utf8');
} catch (err) {
  finish(false, `Could not check the live database: cannot read the setup file (${err.code || 'unreadable'}).`);
}
const wanted = parseSchema(sql);

const env = process.env;
const password = env.SUPABASE_DB_PASSWORD || '';
if (!password) stop({ noPassword: true });

let host = env.SUPABASE_DB_HOST || '';
if (!host) {
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(env.NEXT_PUBLIC_SUPABASE_URL || '');
  if (ref) host = `db.${ref[1]}.supabase.co`;
}
if (!host) stop({ noAddress: true });
const user = env.SUPABASE_DB_USER || 'postgres';

const result = spawnSync(
  'psql',
  [
    '--no-psqlrc', '--tuples-only', '--no-align', '--field-separator=\t',
    '--set=ON_ERROR_STOP=1',
    `--host=${host}`, `--port=${env.SUPABASE_DB_PORT || '5432'}`, `--username=${user}`, '--dbname=postgres',
    '--command', LIVE_SQL,
  ],
  {
    encoding: 'utf8',
    timeout: LIMIT_MS,
    killSignal: 'SIGKILL',
    maxBuffer: 8 * 1024 * 1024,
    env: {
      ...env,
      PATH: `/opt/homebrew/opt/libpq/bin:/usr/local/opt/libpq/bin:/opt/homebrew/bin:/usr/local/bin:${env.PATH || ''}`,
      PGPASSWORD: password,
      PGCONNECT_TIMEOUT: '10',
      PGOPTIONS: '-c default_transaction_read_only=on',
    },
  },
);

const secrets = [password, host, user];
if (result.error) {
  if (result.error.code === 'ENOENT') stop({ notInstalled: true }, secrets);
  if (result.error.code === 'ETIMEDOUT') stop({ timedOut: true }, secrets);
  stop({ stderr: result.error.message }, secrets);
}
if (result.status !== 0) stop({ stderr: result.stderr, status: result.status }, secrets);

const { ok, message } = checkSchema(wanted, parseLive(result.stdout), sql);
finish(ok, message);
