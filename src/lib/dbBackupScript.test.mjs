// scripts/db_backup.sh against a stand-in pg_dump and a throwaway folder (PP-119).
// Never touches the live database or the real copies.
import { test } from "node:test";
import * as fs from "node:fs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const schema = readFileSync(new URL("../../supabase/schema.sql", import.meta.url), "utf8");
const TABLES = [...schema.matchAll(/^create table if not exists ([a-z_]+)/gm)].map((m) => m[1]);
const PASSWORD = "s3cret-pw-value";

// Stand-ins for scripts/db_offsite.mjs (PP-125): the real one needs GitHub and a key.
const stubDir = mkdtempSync(join(tmpdir(), "pp-offsite-stub-"));
const OFFSITE_OK = join(stubDir, "ok.mjs");
const OFFSITE_BAD = join(stubDir, "bad.mjs");
writeFileSync(OFFSITE_OK, 'import { appendFileSync } from "node:fs";\nif (process.env.STUB_OFFSITE_LOG) appendFileSync(process.env.STUB_OFFSITE_LOG, process.argv.slice(2).join(" ") + "\\n");\n');
writeFileSync(OFFSITE_BAD, 'console.error("db-offsite FAILED: stand-in failure.");\nprocess.exit(1);\n');

// A stand-in pg_dump that prints a canned dump (given as a file, via STUB_DUMP)
// or fails (STUB_FAIL).
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "pp-backup-"));
  const stub = join(dir, "fake_pg_dump");
  writeFileSync(stub, '#!/bin/bash\nif [ -n "${STUB_FAIL:-}" ]; then echo "connection to server failed, password $PGPASSWORD" >&2; exit 1; fi\ncat "$STUB_DUMP"\n');
  chmodSync(stub, 0o755);
  const out = join(dir, "backups");
  return { dir, stub, out };
}
const dumpOf = (tables, { closing = true } = {}) =>
  tables.map((t) => `CREATE TABLE public.${t} (\n  id integer\n);\n`).join("\n") + (closing ? "\n-- PostgreSQL database dump complete\n" : "\n");

function run(env, { tables = TABLES, closing = true, fail = false, password = PASSWORD, raw, timeout } = {}) {
  const s = setup();
  const dump = join(s.dir, "dump.sql");
  writeFileSync(dump, raw ?? dumpOf(tables, { closing }));
  const e = { PATH: process.env.PATH, HOME: s.dir, PRESSPLAY_PG_DUMP: s.stub, PRESSPLAY_OFFSITE_SCRIPT: OFFSITE_OK, PRESSPLAY_BACKUP_DIR: s.out,
    SUPABASE_DB_HOST: "example.invalid", STUB_DUMP: dump, ...env };
  if (password) e.SUPABASE_DB_PASSWORD = password;
  if (fail) e.STUB_FAIL = "1";
  const r = spawnSync("bash", [join(process.cwd(), "scripts/db_backup.sh")], { env: e, encoding: "utf8", timeout, killSignal: "SIGKILL" });
  const files = existsSync(s.out) ? readdirSync(s.out).sort() : [];
  const record = existsSync(join(s.out, "last-run.json")) ? readFileSync(join(s.out, "last-run.json"), "utf8") : null;
  return { ...s, r, files, record, parsed: record && JSON.parse(record) };
}
const copies = (files) => files.filter((n) => /^pressplay-\d{4}-\d{2}-\d{2}\.sql\.gz$/.test(n));

test("a complete copy is kept and the record says ok", () => {
  const x = run();
  assert.equal(x.r.status, 0, x.r.stderr);
  assert.equal(copies(x.files).length, 1);
  assert.equal(x.parsed.ok, true);
  assert.ok(!x.record.includes(PASSWORD));
});

test("a complete copy missing one table is kept, the run fails and names the table", () => {
  const missing = TABLES[TABLES.length - 1];
  const x = run({}, { tables: TABLES.slice(0, -1) });
  assert.notEqual(x.r.status, 0);
  assert.equal(copies(x.files).length, 1, "the copy must not be thrown away");
  assert.match(x.r.stderr, new RegExp(`missing the table ${missing}\\b`));
  assert.match(x.r.stderr, /was kept/);
  assert.equal(x.parsed.ok, false);
  assert.equal(x.parsed.copy, copies(x.files)[0]);
  assert.ok(!x.files.some((n) => n.endsWith(".partial")));
});

test("several missing tables are all named", () => {
  const x = run({}, { tables: TABLES.slice(0, -3) });
  assert.notEqual(x.r.status, 0);
  for (const t of TABLES.slice(-3)) assert.match(x.r.stderr, new RegExp(`\\b${t}\\b`));
  assert.match(x.r.stderr, /missing the tables/);
  assert.equal(copies(x.files).length, 1);
});

test("a cut-off, empty or unrelated copy is not kept", () => {
  for (const opts of [{ closing: false }, { raw: "" }, { raw: dumpOf(["not_ours"]) }]) {
    const x = run({}, opts);
    assert.notEqual(x.r.status, 0);
    assert.equal(copies(x.files).length, 0);
    assert.equal(x.parsed.ok, false);
    assert.equal(x.parsed.copy, "");
  }
});

test("a bad run leaves a good copy from the same day untouched", () => {
  const first = run();
  const name = copies(first.files)[0];
  const before = readFileSync(join(first.out, name));
  // Second run into the same folder with a cut-off dump.
  const dump = join(first.dir, "dump2.sql");
  writeFileSync(dump, dumpOf(TABLES, { closing: false }));
  const r = spawnSync("bash", [join(process.cwd(), "scripts/db_backup.sh")], {
    env: { PATH: process.env.PATH, HOME: first.dir, PRESSPLAY_PG_DUMP: first.stub, PRESSPLAY_OFFSITE_SCRIPT: OFFSITE_OK, PRESSPLAY_BACKUP_DIR: first.out,
      SUPABASE_DB_HOST: "example.invalid", SUPABASE_DB_PASSWORD: PASSWORD, STUB_DUMP: dump }, encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.deepEqual(readFileSync(join(first.out, name)), before);
});

test("the newest 14 are kept, counting a copy with a missing table", () => {
  const s = setup();
  fs.mkdirSync(s.out, { recursive: true });
  for (let d = 1; d <= 15; d++) writeFileSync(join(s.out, `pressplay-2020-01-${String(d).padStart(2, "0")}.sql.gz`), gzipSync("x"));
  const dump = join(s.dir, "dump.sql");
  writeFileSync(dump, dumpOf(TABLES.slice(0, -1)));
  const r = spawnSync("bash", [join(process.cwd(), "scripts/db_backup.sh")], {
    env: { PATH: process.env.PATH, HOME: s.dir, PRESSPLAY_PG_DUMP: s.stub, PRESSPLAY_OFFSITE_SCRIPT: OFFSITE_OK, PRESSPLAY_BACKUP_DIR: s.out,
      SUPABASE_DB_HOST: "example.invalid", SUPABASE_DB_PASSWORD: PASSWORD, STUB_DUMP: dump }, encoding: "utf8" });
  assert.notEqual(r.status, 0);
  const kept = copies(readdirSync(s.out));
  assert.equal(kept.length, 14);
  assert.ok(kept.some((n) => !n.startsWith("pressplay-2020")), "today's copy is among the 14");
  assert.ok(!kept.includes("pressplay-2020-01-01.sql.gz"));
});

test("a failed pg_dump and a missing password write a record without the password", () => {
  const a = run({}, { fail: true });
  assert.notEqual(a.r.status, 0);
  assert.equal(a.parsed.ok, false);
  assert.match(a.parsed.reason, /pg_dump did not finish/);
  assert.ok(!a.record.includes(PASSWORD));
  assert.ok(!a.r.stderr.includes(PASSWORD));

  const b = run({}, { password: "" });
  assert.notEqual(b.r.status, 0);
  assert.equal(b.parsed.ok, false);
  assert.match(b.parsed.reason, /SUPABASE_DB_PASSWORD is not set/);
});

test("a failed final rename still leaves a failed record, not the old ok", () => {
  const s = setup();
  fs.mkdirSync(s.out, { recursive: true });
  writeFileSync(join(s.out, "last-run.json"), '{ "ok": true, "at": "old", "reason": "", "copy": "x" }\n');
  const shim = join(s.dir, "shim");
  fs.mkdirSync(shim);
  writeFileSync(join(shim, "mv"), '#!/bin/bash\nlast="${@: -1}"\ncase "$1" in *.partial) case "$last" in *.sql.gz) exit 1;; esac;; esac\nexec /bin/mv "$@"\n');
  chmodSync(join(shim, "mv"), 0o755);
  const dump = join(s.dir, "dump.sql");
  writeFileSync(dump, dumpOf(TABLES));
  const r = spawnSync("bash", [join(process.cwd(), "scripts/db_backup.sh")], {
    env: { PATH: `${shim}:${process.env.PATH}`, HOME: s.dir, PRESSPLAY_PG_DUMP: s.stub, PRESSPLAY_OFFSITE_SCRIPT: OFFSITE_OK, PRESSPLAY_BACKUP_DIR: s.out,
      SUPABASE_DB_HOST: "example.invalid", SUPABASE_DB_PASSWORD: PASSWORD, STUB_DUMP: dump }, encoding: "utf8" });
  assert.notEqual(r.status, 0);
  const rec = JSON.parse(readFileSync(join(s.out, "last-run.json"), "utf8"));
  assert.equal(rec.ok, false);
  assert.match(rec.reason, /stopped unexpectedly/);
  assert.equal(copies(readdirSync(s.out)).length, 0);
});

test("a record that cannot be written fails the run loudly and clears the old ok", () => {
  const s = setup();
  fs.mkdirSync(join(s.out, ".last-run.json.tmp"), { recursive: true }); // blocks the temporary file
  writeFileSync(join(s.out, "last-run.json"), '{ "ok": true, "at": "old", "reason": "", "copy": "x" }\n');
  const dump = join(s.dir, "dump.sql");
  writeFileSync(dump, dumpOf(TABLES));
  const r = spawnSync("bash", [join(process.cwd(), "scripts/db_backup.sh")], {
    env: { PATH: process.env.PATH, HOME: s.dir, PRESSPLAY_PG_DUMP: s.stub, PRESSPLAY_OFFSITE_SCRIPT: OFFSITE_OK, PRESSPLAY_BACKUP_DIR: s.out,
      SUPABASE_DB_HOST: "example.invalid", SUPABASE_DB_PASSWORD: PASSWORD, STUB_DUMP: dump }, encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /could not be saved/);
  assert.ok(!r.stdout.includes("db-backup ok"));
  assert.ok(!existsSync(join(s.out, "last-run.json")), "the old ok record must not stand");
});

test("a good copy is handed to the off-Mini step by name", () => {
  const log = join(mkdtempSync(join(tmpdir(), "pp-log-")), "calls.txt");
  const x = run({ STUB_OFFSITE_LOG: log });
  assert.equal(x.r.status, 0, x.r.stderr);
  const calls = readFileSync(log, "utf8").trim().split("\n");
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^upload .*pressplay-\d{4}-\d{2}-\d{2}\.sql\.gz$/);
});

test("a failed off-Mini copy fails the run but never touches the local record or copy", () => {
  const x = run({ PRESSPLAY_OFFSITE_SCRIPT: OFFSITE_BAD });
  assert.notEqual(x.r.status, 0);
  assert.match(x.r.stderr, /stand-in failure/);
  assert.equal(copies(x.files).length, 1, "the local copy stays");
  assert.equal(x.parsed.ok, true, "last-run.json reports the local backup alone");
  assert.equal(x.parsed.copy, copies(x.files)[0]);
  assert.match(x.r.stdout, /db-backup ok/);
});

test("a copy kept despite a missing table is still sent off the Mini", () => {
  const log = join(mkdtempSync(join(tmpdir(), "pp-log-")), "calls.txt");
  const x = run({ STUB_OFFSITE_LOG: log }, { tables: TABLES.slice(0, -1) });
  assert.notEqual(x.r.status, 0);
  assert.equal(readFileSync(log, "utf8").trim().split("\n").length, 1);
  assert.equal(x.parsed.ok, false);
  assert.match(x.parsed.reason, /was kept/);
});

test("a cut-off dump is never sent off the Mini", () => {
  const log = join(mkdtempSync(join(tmpdir(), "pp-log-")), "calls.txt");
  run({ STUB_OFFSITE_LOG: log }, { closing: false });
  assert.ok(!existsSync(log));
});

// PP-125 review: the local record is final before the off-Mini step starts.
const OFFSITE_HANG = join(stubDir, "hang.mjs");
writeFileSync(OFFSITE_HANG, 'setTimeout(() => {}, 4000);\n');

test("an off-Mini step that hangs and is killed still leaves the local record ok, naming the copy", () => {
  const x = run({ PRESSPLAY_OFFSITE_SCRIPT: OFFSITE_HANG }, { timeout: 2500 });
  assert.equal(copies(x.files).length, 1);
  assert.equal(x.parsed.ok, true, "last-run.json must already say ok");
  assert.equal(x.parsed.copy, copies(x.files)[0]);
  assert.match(x.r.stdout, /db-backup ok/);
});

test("a hung off-Mini step after a copy kept with a missing table still records that copy", () => {
  const x = run({ PRESSPLAY_OFFSITE_SCRIPT: OFFSITE_HANG }, { tables: TABLES.slice(0, -1), timeout: 2500 });
  assert.equal(x.parsed.ok, false);
  assert.match(x.parsed.reason, /was kept/);
  assert.equal(x.parsed.copy, copies(x.files)[0]);
});

test("a gh call that stalls is stopped and reported as one plain failed step", () => {
  const dir = mkdtempSync(join(tmpdir(), "pp-gh-"));
  const gh = join(dir, "gh");
  writeFileSync(gh, "#!/bin/bash\nsleep 5\n");
  chmodSync(gh, 0o755);
  const copy = join(dir, "pressplay-2026-12-28.sql.gz");
  writeFileSync(copy, gzipSync("-- PostgreSQL database dump complete\n"));
  const r = spawnSync("node", [join(process.cwd(), "scripts/db_offsite.mjs"), "upload", copy], {
    env: { PATH: process.env.PATH, HOME: dir, PRESSPLAY_BACKUP_DIR: dir, PRESSPLAY_GH: gh, PRESSPLAY_GH_TIMEOUT_MS: "300", PRESSPLAY_BACKUP_KEY: "made-up-key-for-test" },
    encoding: "utf8", timeout: 4000 });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /db-offsite FAILED/);
  assert.match(r.stderr, /stopped/);
  assert.ok(!r.stderr.includes("made-up-key-for-test"));
});
