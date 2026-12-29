// The encrypted copy of each nightly database backup that leaves the Mini (PP-125).
//
// Everything here takes its outside world as an argument (`gh`, the key, the
// folders), so the tests drive every branch without GitHub, a real key or a
// real copy. The thin runner is scripts/db_offsite.mjs.
//
// Never leaves the Mini unencrypted: the file is sealed with AES-256-GCM
// (built into Node, and it also detects a damaged or tampered file) BEFORE any
// upload. The key is PRESSPLAY_BACKUP_KEY from Doppler; it is only ever read
// from the environment, never printed, never on a command line.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const KEEP = 14;
export const MAX_AGE_HOURS = 36;
export const RECORD_FILE = "offsite-last-run.json";
export const MIN_KEY_LENGTH = 20;

const MAGIC = Buffer.from("PPBK1");
const SALT_LEN = 16;
const IV_LEN = 12;
const TAG_LEN = 16;
const HEADER_LEN = MAGIC.length + SALT_LEN + IV_LEN;

/** A step that failed, in words a person can read. */
export class OffsiteError extends Error {}

const deriveKey = (secret, salt) => scryptSync(secret, salt, 32);

/** Seals `plain` (a Buffer) with the secret: MAGIC | salt | iv | ciphertext | tag. */
export function encrypt(plain, secret) {
  if (typeof secret !== "string" || secret.length < MIN_KEY_LENGTH) {
    throw new OffsiteError(`the backup key is too short (it needs at least ${MIN_KEY_LENGTH} characters).`);
  }
  const salt = randomBytes(SALT_LEN);
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(secret, salt), iv);
  cipher.setAAD(MAGIC);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, body, cipher.getAuthTag()]);
}

/** Opens what `encrypt` made. A wrong key, a changed byte or a cut-off file all throw one plain error. */
export function decrypt(sealed, secret) {
  if (!Buffer.isBuffer(sealed) || sealed.length < HEADER_LEN + TAG_LEN || !sealed.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new OffsiteError("the file is not an encrypted PressPlay backup (or it is cut off).");
  }
  const salt = sealed.subarray(MAGIC.length, MAGIC.length + SALT_LEN);
  const iv = sealed.subarray(MAGIC.length + SALT_LEN, HEADER_LEN);
  const tag = sealed.subarray(sealed.length - TAG_LEN);
  const body = sealed.subarray(HEADER_LEN, sealed.length - TAG_LEN);
  try {
    const decipher = createDecipheriv("aes-256-gcm", deriveKey(String(secret ?? ""), salt), iv);
    decipher.setAAD(MAGIC);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]);
  } catch {
    throw new OffsiteError("the file could not be decrypted: the key is wrong or the file is damaged.");
  }
}

const DAY = /^pressplay-(\d{4}-\d{2}-\d{2})\.sql\.gz$/;

/** `pressplay-2026-12-28.sql.gz` -> the release tag `pressplay-2026-12-28`, or null. */
export function releaseTagOf(fileName) {
  const m = DAY.exec(fileName);
  return m ? `pressplay-${m[1]}` : null;
}

/** The encrypted file's name inside a release. */
export const assetNameOf = (tag) => `${tag}.sql.gz.enc`;

/** The dated releases to remove so the newest `keep` stay; any other release is never touched. */
export function releasesToPrune(tags, keep = KEEP) {
  const dated = [...new Set(tags)].filter((t) => /^pressplay-\d{4}-\d{2}-\d{2}$/.test(t)).sort().reverse();
  return dated.slice(keep);
}

/** The private repository's name: the project's own repository with -machine-backup on the end. */
export function offsiteRepoOf(githubRepo) {
  if (typeof githubRepo !== "string" || !/^[\w.-]+\/[\w.-]+$/.test(githubRepo)) {
    throw new OffsiteError("spirality.project.json has no usable githubRepo, so the off-Mini repository's name cannot be worked out.");
  }
  return `${githubRepo}-machine-backup`;
}

// Anything that could carry the key out in a message is scrubbed.
const scrub = (text, secret) => {
  let t = String(text ?? "");
  if (secret) t = t.split(secret).join("***");
  return t.replace(/\s+/g, " ").trim();
};

/**
 * `gh` is (args) => { status, stdout, stderr } (a Buffer-or-string stdout).
 * Runs it and throws one plain error on a non-zero status.
 */
function must(gh, step, args, secret) {
  const r = gh(args);
  if (r.status !== 0) {
    const why = scrub(r.stderr || r.stdout, secret).slice(0, 300) || `exit status ${r.status}`;
    throw new OffsiteError(`${step}: ${why}`);
  }
  return r;
}

/** Throws unless GitHub says the repository is private. Anything unclear counts as not private. */
export function requirePrivate(gh, repo, secret) {
  const r = gh(["repo", "view", repo, "--json", "visibility"]);
  if (r.status !== 0) {
    throw new OffsiteError(`the off-Mini repository ${repo} could not be checked (${scrub(r.stderr || r.stdout, secret).slice(0, 200) || `exit status ${r.status}`}); nothing was uploaded. Is it created, and is gh signed in?`);
  }
  let visibility;
  try { visibility = JSON.parse(String(r.stdout)).visibility; } catch { visibility = undefined; }
  if (visibility !== "PRIVATE") {
    throw new OffsiteError(`the off-Mini repository ${repo} is not confirmed private (GitHub says ${visibility ? `"${visibility}"` : "nothing readable"}); nothing was uploaded.`);
  }
}

function listTags(gh, repo, secret) {
  const r = must(gh, "list releases", ["release", "list", "--repo", repo, "--limit", "500", "--json", "tagName"], secret);
  try { return JSON.parse(String(r.stdout)).map((x) => x.tagName); } catch { throw new OffsiteError("list releases: `gh release list` did not answer in JSON."); }
}

function downloadAsset(gh, repo, tag, dir, secret) {
  const asset = assetNameOf(tag);
  must(gh, `download ${tag}`, ["release", "download", tag, "--repo", repo, "--pattern", asset, "--dir", dir, "--clobber"], secret);
  try { return readFileSync(join(dir, asset)); } catch { throw new OffsiteError(`download ${tag}: GitHub sent no file named ${asset}.`); }
}

/**
 * Encrypts the copy at `copyPath`, uploads it as a release in `repo`, reads it
 * back (download, decrypt, compare byte for byte with the copy on the Mini),
 * and only then removes releases past the newest `keep`.
 * Returns { tag, asset, bytes, removed }.
 */
export function uploadOffsite({ gh, repo, secret, copyPath, keep = KEEP }) {
  const name = copyPath.split("/").pop();
  const tag = releaseTagOf(name);
  if (!tag) throw new OffsiteError(`${name} is not a pressplay-YYYY-MM-DD.sql.gz copy.`);
  if (!secret) throw new OffsiteError("PRESSPLAY_BACKUP_KEY is not set (it belongs in Doppler, project pressplay); nothing was uploaded.");
  if (secret.length < MIN_KEY_LENGTH) throw new OffsiteError(`PRESSPLAY_BACKUP_KEY is too short (it needs at least ${MIN_KEY_LENGTH} characters); nothing was uploaded.`);

  requirePrivate(gh, repo, secret);

  const plain = readFileSync(copyPath);
  const sealed = encrypt(plain, secret);
  const asset = assetNameOf(tag);
  const work = mkdtempSync(join(tmpdir(), "pp-offsite-"));
  try {
    const up = join(work, asset);
    writeFileSync(up, sealed, { mode: 0o600 });
    const existing = listTags(gh, repo, secret);
    if (existing.includes(tag)) {
      must(gh, "upload", ["release", "upload", tag, up, "--repo", repo, "--clobber"], secret);
    } else {
      must(gh, "upload", ["release", "create", tag, up, "--repo", repo, "--title", tag,
        "--notes", "Encrypted nightly copy of PressPlay's database. Only the key in Doppler opens it."], secret);
    }

    const back = join(work, "back");
    mkdirSync(back);
    let again;
    try { again = decrypt(downloadAsset(gh, repo, tag, back, secret), secret); }
    catch (err) { throw new OffsiteError(`read back: ${err.message}`); }
    if (!again.equals(plain)) throw new OffsiteError("read back: the file downloaded from GitHub does not match the copy on the Mini.");

    const removed = releasesToPrune(listTags(gh, repo, secret), keep);
    for (const old of removed) must(gh, "prune", ["release", "delete", old, "--repo", repo, "--yes", "--cleanup-tag"], secret);
    return { tag, asset, bytes: sealed.length, removed };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/**
 * Fetches one night's copy (the newest when `day` is empty), decrypts it and
 * writes it into `outDir` (made private) as pressplay-YYYY-MM-DD.sql.gz.
 * Returns { file, tag }.
 */
export function fetchOffsite({ gh, repo, secret, day, outDir }) {
  if (!secret) throw new OffsiteError("PRESSPLAY_BACKUP_KEY is not set (it belongs in Doppler, project pressplay).");
  let tag;
  if (day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new OffsiteError(`"${day}" is not a date; write it as YYYY-MM-DD.`);
    tag = `pressplay-${day}`;
  } else {
    const dated = listTags(gh, repo, secret).filter((t) => /^pressplay-\d{4}-\d{2}-\d{2}$/.test(t)).sort().reverse();
    if (!dated.length) throw new OffsiteError(`${repo} holds no pressplay-YYYY-MM-DD copy.`);
    tag = dated[0];
  }
  const work = mkdtempSync(join(tmpdir(), "pp-offsite-"));
  try {
    const plain = decrypt(downloadAsset(gh, repo, tag, work, secret), secret);
    mkdirSync(outDir, { recursive: true, mode: 0o700 });
    const file = join(outDir, `${tag}.sql.gz`);
    writeFileSync(file, plain, { mode: 0o600 });
    return { file, tag };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/**
 * The run record (offsite-last-run.json): { ok, at, reason, copy, lastGoodAt, lastGoodCopy }.
 * A failed run keeps the previous good time, so the check can say how old the newest good copy is.
 */
export function nextRecord(previous, { ok, at, reason, copy }) {
  const prev = previous && typeof previous === "object" ? previous : {};
  return {
    ok, at, reason: reason || "", copy: copy || "",
    lastGoodAt: ok ? at : prev.lastGoodAt || "",
    lastGoodCopy: ok ? copy : prev.lastGoodCopy || "",
  };
}

/**
 * The hourly check. record: what the run left, undefined when there is none yet,
 * or { unreadable: "<why>" }. Returns { ok, message }: one plain line.
 */
export function checkOffsite(record, now) {
  if (record === undefined) {
    return { ok: false, message: `No off-Mini copy has been recorded yet: ${RECORD_FILE} does not exist. The private repository and PRESSPLAY_BACKUP_KEY may not be set up, or no backup has run since.` };
  }
  if (record && record.unreadable) return { ok: false, message: `The off-Mini copy's record (${RECORD_FILE}) cannot be read: ${record.unreadable}.` };
  if (typeof record !== "object" || record === null || typeof record.ok !== "boolean") {
    return { ok: false, message: `The off-Mini copy's record (${RECORD_FILE}) cannot be read: it is not the expected shape.` };
  }
  const goodAt = Date.parse(record.lastGoodAt || "");
  const good = Number.isNaN(goodAt) ? "No good off-Mini copy has landed yet." : `The newest good one is ${record.lastGoodCopy || "a copy"}, ${Math.floor((now - goodAt) / 36e5)} hours old.`;
  if (!record.ok) {
    const reason = String(record.reason || "no reason was recorded").replace(/\s+/g, " ").trim().replace(/\.$/, "");
    return { ok: false, message: `The last off-Mini copy run failed${record.at ? ` (${record.at})` : ""}: ${reason}. The copy on the Mini is untouched. ${good}` };
  }
  const at = Date.parse(record.at || "");
  if (Number.isNaN(at)) return { ok: false, message: `The off-Mini copy's record (${RECORD_FILE}) cannot be read: its time is not a date.` };
  const ageHours = (now - at) / 36e5;
  if (ageHours > MAX_AGE_HOURS) {
    return { ok: false, message: `The newest good off-Mini copy (${record.copy || "unnamed"}) is ${Math.floor(ageHours)} hours old; it should be under ${MAX_AGE_HOURS}.` };
  }
  return { ok: true, message: `Off-Mini copy ok: ${record.copy || "a copy"}, ${Math.floor(ageHours)} hours old.` };
}
