// The off-Mini copy's encryption, upload, read-back, pruning and check (PP-125).
// A made-up key, made-up data and an in-memory stand-in for gh: never a real copy, never GitHub.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { spawnSync } from "node:child_process";
import {
  checkOffsite, decrypt, encrypt, fetchOffsite, nextRecord, offsiteRepoOf, releaseTagOf, releasesToPrune, uploadOffsite, OffsiteError,
} from "./dbOffsite.js";

const KEY = "made-up-test-key-0123456789-abcdef";
const REPO = "owner/pressplay-machine-backup";
const SQL = "CREATE TABLE public.games (id integer);\nINSERT INTO auth.users VALUES ('someone@example.com','$2a$hash');\n";

// A stand-in for gh holding releases in memory. `opts` can break one behaviour.
function fakeGh({ visibility = "PRIVATE", tags = [], failOn = null, corrupt = false, wrongBytes = false } = {}) {
  const releases = new Map(tags.map((t) => [t, null]));
  const calls = [];
  const gh = (args) => {
    calls.push(args.join(" "));
    const [a, b] = args;
    if (failOn && `${a} ${b}` === failOn) return { status: 1, stdout: "", stderr: `boom with key ${KEY}` };
    if (a === "repo" && b === "view") return { status: 0, stdout: JSON.stringify({ visibility }), stderr: "" };
    if (a === "release" && b === "list") return { status: 0, stdout: JSON.stringify([...releases.keys()].map((tagName) => ({ tagName }))), stderr: "" };
    if (a === "release" && (b === "create" || b === "upload")) {
      const tag = args[2];
      const file = args[3];
      releases.set(tag, readFileSync(file));
      return { status: 0, stdout: "", stderr: "" };
    }
    if (a === "release" && b === "download") {
      const tag = args[2];
      const dir = args[args.indexOf("--dir") + 1];
      let data = releases.get(tag);
      if (!data) return { status: 1, stdout: "", stderr: "release not found" };
      if (corrupt) { data = Buffer.from(data); data[data.length - 20] ^= 1; }
      if (wrongBytes) data = encrypt(Buffer.from("something else"), KEY);
      writeFileSync(join(dir, args[args.indexOf("--pattern") + 1]), data);
      return { status: 0, stdout: "", stderr: "" };
    }
    if (a === "release" && b === "delete") { releases.delete(args[2]); return { status: 0, stdout: "", stderr: "" }; }
    return { status: 1, stdout: "", stderr: `unexpected gh ${args.join(" ")}` };
  };
  return { gh, releases, calls };
}

function copyFile(day = "2026-12-28") {
  const dir = mkdtempSync(join(tmpdir(), "pp-offsite-test-"));
  const copyPath = join(dir, `pressplay-${day}.sql.gz`);
  writeFileSync(copyPath, gzipSync(SQL));
  return { dir, copyPath };
}

test("encrypt then decrypt returns the same bytes, and the sealed file is not readable", () => {
  const plain = gzipSync(SQL);
  const sealed = encrypt(plain, KEY);
  assert.deepEqual(decrypt(sealed, KEY), plain);
  assert.throws(() => gunzipSync(sealed));
  assert.ok(!sealed.includes("someone@example.com"));
  assert.ok(!encrypt(Buffer.from(SQL), KEY).toString("latin1").includes("auth.users"));
  assert.notDeepEqual(encrypt(plain, KEY), sealed, "a fresh salt and iv each time");
});

test("one changed byte makes decryption fail, anywhere in the file", () => {
  const sealed = encrypt(gzipSync(SQL), KEY);
  for (const i of [0, 6, 25, 40, sealed.length - 5, sealed.length - 1]) {
    const bad = Buffer.from(sealed);
    bad[i] ^= 1;
    assert.throws(() => decrypt(bad, KEY), OffsiteError, `byte ${i}`);
  }
  assert.throws(() => decrypt(sealed.subarray(0, sealed.length - 1), KEY), OffsiteError);
  assert.throws(() => decrypt(Buffer.from("not a backup"), KEY), /not an encrypted PressPlay backup/);
});

test("a wrong key fails, and a short key is refused", () => {
  const sealed = encrypt(gzipSync(SQL), KEY);
  assert.throws(() => decrypt(sealed, KEY + "x"), /key is wrong or the file is damaged/);
  assert.throws(() => decrypt(sealed, ""), OffsiteError);
  assert.throws(() => encrypt(Buffer.from("x"), "short"), /too short/);
  assert.throws(() => encrypt(Buffer.from("x"), undefined), /too short/);
});

test("the tag, the repository name and the prune list", () => {
  assert.equal(releaseTagOf("pressplay-2026-12-28.sql.gz"), "pressplay-2026-12-28");
  assert.equal(releaseTagOf("pressplay-2026-12-28.sql.gz.partial"), null);
  assert.equal(offsiteRepoOf("mentor24-maker/pressplay"), "mentor24-maker/pressplay-machine-backup");
  assert.throws(() => offsiteRepoOf(undefined), OffsiteError);
  const tags = Array.from({ length: 16 }, (_, i) => `pressplay-2026-12-${String(i + 1).padStart(2, "0")}`);
  assert.deepEqual(releasesToPrune([...tags, "notes", "tracker-2026-01-01"], 14), ["pressplay-2026-12-02", "pressplay-2026-12-01"]);
  assert.deepEqual(releasesToPrune(tags.slice(0, 14), 14), []);
});

test("an upload is sealed, read back and matched", () => {
  const { copyPath } = copyFile();
  const g = fakeGh();
  const r = uploadOffsite({ gh: g.gh, repo: REPO, secret: KEY, copyPath });
  assert.equal(r.tag, "pressplay-2026-12-28");
  const stored = g.releases.get("pressplay-2026-12-28");
  assert.ok(stored && stored.length > 0);
  assert.throws(() => gunzipSync(stored), "what GitHub holds is not gzip");
  assert.deepEqual(decrypt(stored, KEY), readFileSync(copyPath));
  assert.ok(g.calls.every((c) => !c.includes(KEY)), "the key is never on a command line");
  assert.ok(g.calls.some((c) => c.startsWith("release download")), "it was read back");
});

test("running again the same night replaces that night's file", () => {
  const { copyPath } = copyFile();
  const g = fakeGh({ tags: ["pressplay-2026-12-28"] });
  uploadOffsite({ gh: g.gh, repo: REPO, secret: KEY, copyPath });
  assert.ok(g.calls.some((c) => c.startsWith("release upload pressplay-2026-12-28")));
  assert.ok(!g.calls.some((c) => c.startsWith("release create")));
});

test("a repository that is not private, or cannot be told, gets nothing", () => {
  for (const visibility of ["PUBLIC", "INTERNAL", null]) {
    const { copyPath } = copyFile();
    const g = fakeGh({ visibility });
    assert.throws(() => uploadOffsite({ gh: g.gh, repo: REPO, secret: KEY, copyPath }), /not confirmed private/);
    assert.equal(g.releases.size, 0);
    assert.ok(!g.calls.some((c) => c.startsWith("release create") || c.startsWith("release upload")));
  }
  const { copyPath } = copyFile();
  const g = fakeGh({ failOn: "repo view" });
  assert.throws(() => uploadOffsite({ gh: g.gh, repo: REPO, secret: KEY, copyPath }), /could not be checked/);
  assert.equal(g.releases.size, 0);
});

test("no key uploads nothing and says so", () => {
  const { copyPath } = copyFile();
  const g = fakeGh();
  assert.throws(() => uploadOffsite({ gh: g.gh, repo: REPO, secret: "", copyPath }), /PRESSPLAY_BACKUP_KEY is not set/);
  assert.throws(() => uploadOffsite({ gh: g.gh, repo: REPO, secret: "short", copyPath }), /too short/);
  assert.deepEqual(g.calls, [], "gh was not even asked");
});

test("a failed upload fails, leaves the Mini's copy alone, and never prints the key", () => {
  const { copyPath } = copyFile();
  const before = readFileSync(copyPath);
  const g = fakeGh({ failOn: "release create" });
  let err;
  try { uploadOffsite({ gh: g.gh, repo: REPO, secret: KEY, copyPath }); } catch (e) { err = e; }
  assert.match(err.message, /^upload: /);
  assert.ok(!err.message.includes(KEY));
  assert.deepEqual(readFileSync(copyPath), before);
});

test("a read-back that is damaged or does not match fails, and nothing is pruned", () => {
  for (const opts of [{ corrupt: true }, { wrongBytes: true }]) {
    const { copyPath } = copyFile();
    const tags = Array.from({ length: 15 }, (_, i) => `pressplay-2026-11-${String(i + 1).padStart(2, "0")}`);
    const g = fakeGh({ tags, ...opts });
    assert.throws(() => uploadOffsite({ gh: g.gh, repo: REPO, secret: KEY, copyPath }), /^OffsiteError|read back/);
    assert.ok(!g.calls.some((c) => c.startsWith("release delete")), "older copies stay when tonight's did not read back");
    assert.equal(g.releases.size, 16);
  }
});

test("only after the read-back, the newest 14 stay", () => {
  const { copyPath } = copyFile("2026-12-28");
  const tags = Array.from({ length: 15 }, (_, i) => `pressplay-2026-12-${String(i + 1).padStart(2, "0")}`);
  const g = fakeGh({ tags: [...tags, "something-else"] });
  const r = uploadOffsite({ gh: g.gh, repo: REPO, secret: KEY, copyPath });
  const dated = [...g.releases.keys()].filter((t) => t.startsWith("pressplay-"));
  assert.equal(dated.length, 14);
  assert.ok(dated.includes("pressplay-2026-12-28"));
  assert.ok(g.releases.has("something-else"), "a release that is not ours is never touched");
  assert.equal(r.removed.length, 2);
  const lastDownload = g.calls.map((c) => c.split(" ").slice(0, 2).join(" ")).lastIndexOf("release download");
  const firstDelete = g.calls.findIndex((c) => c.startsWith("release delete"));
  assert.ok(firstDelete > lastDownload);
});

test("a fetched copy is decrypted into a private folder and matches the original", () => {
  const { copyPath, dir } = copyFile();
  const g = fakeGh();
  uploadOffsite({ gh: g.gh, repo: REPO, secret: KEY, copyPath });
  const outDir = join(dir, "restore");
  const { file, tag } = fetchOffsite({ gh: g.gh, repo: REPO, secret: KEY, outDir });
  assert.equal(tag, "pressplay-2026-12-28");
  assert.deepEqual(readFileSync(file), readFileSync(copyPath));
  assert.equal(statSync(outDir).mode & 0o077, 0, "the folder is private");
  assert.equal(statSync(file).mode & 0o077, 0, "the file is private");
  assert.equal(gunzipSync(readFileSync(file)).toString(), SQL);
  assert.throws(() => fetchOffsite({ gh: g.gh, repo: REPO, secret: KEY + "x", outDir: join(dir, "r2"), day: "2026-12-28" }), /key is wrong/);
  assert.ok(!existsSync(join(dir, "r2", "pressplay-2026-12-28.sql.gz")));
  assert.throws(() => fetchOffsite({ gh: g.gh, repo: REPO, secret: KEY, outDir, day: "yesterday" }), /not a date/);
});

test("the record keeps the last good time through a failed run", () => {
  const a = nextRecord(undefined, { ok: true, at: "2026-12-28T10:00:00Z", reason: "", copy: "pressplay-2026-12-28.sql.gz" });
  const b = nextRecord(a, { ok: false, at: "2026-12-29T10:00:00Z", reason: "gh down", copy: "pressplay-2026-12-29.sql.gz" });
  assert.equal(b.ok, false);
  assert.equal(b.lastGoodAt, "2026-12-28T10:00:00Z");
  assert.equal(b.lastGoodCopy, "pressplay-2026-12-28.sql.gz");
  assert.equal(nextRecord(undefined, { ok: false, at: "x", reason: "r", copy: "" }).lastGoodAt, "");
});

test("the check: fresh ok, no record, failed, old, unreadable", () => {
  const now = Date.parse("2026-12-29T12:00:00Z");
  const ok = { ok: true, at: "2026-12-29T03:00:00Z", reason: "", copy: "pressplay-2026-12-29.sql.gz", lastGoodAt: "2026-12-29T03:00:00Z", lastGoodCopy: "pressplay-2026-12-29.sql.gz" };
  assert.equal(checkOffsite(ok, now).ok, true);
  assert.match(checkOffsite(ok, now).message, /9 hours old/);
  for (const [rec, re] of [
    [undefined, /No off-Mini copy has been recorded/],
    [{ unreadable: "it is not valid JSON" }, /cannot be read: it is not valid JSON/],
    [{ ok: "yes" }, /not the expected shape/],
    [{ ...ok, ok: false, reason: "PRESSPLAY_BACKUP_KEY is not set (it belongs in Doppler); nothing was uploaded." }, /failed.*PRESSPLAY_BACKUP_KEY is not set.*untouched.*9 hours old/],
    [{ ...ok, at: "2026-12-27T00:00:00Z" }, /60 hours old/],
    [{ ...ok, at: "garbage" }, /not a date/],
  ]) {
    const r = checkOffsite(rec, now);
    assert.equal(r.ok, false);
    assert.match(r.message, re);
    assert.ok(!r.message.includes("\n"));
  }
  assert.equal(checkOffsite({ ...ok, at: "2026-12-28T00:00:00Z" }, now).ok, true, "36 hours is still fine");
  assert.equal(checkOffsite({ ...ok, ok: false, lastGoodAt: "" }, now).ok, false);
});

// The runner end to end, with a stand-in gh program, a throwaway folder and a made-up key.
function runScript(args, env) {
  const dir = mkdtempSync(join(tmpdir(), "pp-offsite-run-"));
  const g = join(dir, "fake_gh.mjs");
  writeFileSync(g, `#!/usr/bin/env node
import { appendFileSync, readFileSync, writeFileSync, existsSync } from "node:fs";
const a = process.argv.slice(2);
appendFileSync(process.env.GH_LOG, a.join(" ") + "\\n");
if (a[0] === "repo") { console.log(JSON.stringify({ visibility: process.env.GH_VIS || "PRIVATE" })); process.exit(0); }
const store = process.env.GH_STORE;
if (a[1] === "list") { console.log(JSON.stringify(existsSync(store) ? [{ tagName: "pressplay-2026-12-28" }] : [])); process.exit(0); }
if (a[1] === "create" || a[1] === "upload") { writeFileSync(store, readFileSync(a[3])); process.exit(0); }
if (a[1] === "download") { writeFileSync(a[a.indexOf("--dir") + 1] + "/" + a[a.indexOf("--pattern") + 1], readFileSync(store)); process.exit(0); }
process.exit(1);
`, { mode: 0o755 });
  const { copyPath } = copyFile();
  const backups = join(dir, "backups");
  const full = { PATH: process.env.PATH, HOME: dir, PRESSPLAY_BACKUP_DIR: backups, PRESSPLAY_GH: g,
    GH_LOG: join(dir, "gh.log"), GH_STORE: join(dir, "store.bin"), PRESSPLAY_FETCH_DIR: join(dir, "restore"), ...env };
  const r = spawnSync("node", [join(process.cwd(), "scripts/db_offsite.mjs"), ...args(copyPath)], { env: full, encoding: "utf8" });
  const rec = existsSync(join(backups, "offsite-last-run.json")) ? JSON.parse(readFileSync(join(backups, "offsite-last-run.json"), "utf8")) : null;
  return { r, rec, dir, backups, log: existsSync(full.GH_LOG) ? readFileSync(full.GH_LOG, "utf8") : "" };
}

test("the runner uploads, records ok, and never prints the key", () => {
  const x = runScript((c) => ["upload", c], { PRESSPLAY_BACKUP_KEY: KEY });
  assert.equal(x.r.status, 0, x.r.stderr);
  assert.match(x.r.stdout, /db-offsite ok: pressplay-2026-12-28\.sql\.gz/);
  assert.equal(x.rec.ok, true);
  assert.ok(!x.r.stdout.includes(KEY) && !x.r.stderr.includes(KEY) && !JSON.stringify(x.rec).includes(KEY) && !x.log.includes(KEY));
  assert.ok(!readdirSync(x.backups).some((n) => n.endsWith(".tmp")));
});

test("the runner with no key fails with one plain line and a failed record", () => {
  const x = runScript((c) => ["upload", c], {});
  assert.equal(x.r.status, 1);
  assert.match(x.r.stderr, /PRESSPLAY_BACKUP_KEY is not set.*untouched/);
  assert.equal(x.rec.ok, false);
  assert.ok(!x.log.includes("release create"));
});

test("the runner with a public repository uploads nothing", () => {
  const x = runScript((c) => ["upload", c], { PRESSPLAY_BACKUP_KEY: KEY, GH_VIS: "PUBLIC" });
  assert.equal(x.r.status, 1);
  assert.match(x.r.stderr, /not confirmed private/);
  assert.ok(!x.log.includes("release"));
  assert.equal(x.rec.ok, false);
});

test("the runner's fetch writes a decrypted copy and names the restore check", () => {
  const dir = mkdtempSync(join(tmpdir(), "pp-offsite-run2-"));
  const up = runScript((c) => ["upload", c], { PRESSPLAY_BACKUP_KEY: KEY });
  assert.equal(up.r.status, 0, up.r.stderr);
  const r = spawnSync("node", [join(process.cwd(), "scripts/db_offsite.mjs"), "fetch"], {
    env: { PATH: process.env.PATH, HOME: dir, PRESSPLAY_BACKUP_KEY: KEY, PRESSPLAY_GH: join(up.dir, "fake_gh.mjs"), GH_LOG: join(dir, "log"),
      GH_STORE: join(up.dir, "store.bin"), PRESSPLAY_FETCH_DIR: join(dir, "restore") }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /npm run db-restore:check -- .*pressplay-2026-12-28\.sql\.gz/);
  assert.equal(gunzipSync(readFileSync(join(dir, "restore", "pressplay-2026-12-28.sql.gz"))).toString(), SQL);
});

test("the check script reads the record and exits by it", () => {
  const dir = mkdtempSync(join(tmpdir(), "pp-offsite-chk-"));
  const run = () => spawnSync("node", [join(process.cwd(), "scripts/db_offsite_check.mjs")], { env: { PATH: process.env.PATH, PRESSPLAY_BACKUP_DIR: dir }, encoding: "utf8" });
  assert.equal(run().status, 1);
  const now = new Date().toISOString();
  writeFileSync(join(dir, "offsite-last-run.json"), JSON.stringify({ ok: true, at: now, reason: "", copy: "pressplay-2026-12-28.sql.gz", lastGoodAt: now, lastGoodCopy: "x" }));
  const ok = run();
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /Off-Mini copy ok/);
  writeFileSync(join(dir, "offsite-last-run.json"), "{ nope");
  assert.equal(run().status, 1);
});
