// The admin follows the Alphire UX base values (PP-80, docs/ALPHIRE_UX.md):
// 1. the values in src/lib/alphireTokens.json are the ones recorded from one alphire-ux commit (fingerprint below);
// 2. admin.css carries exactly those values, and a changed one is named in the failure;
// 3. every rule in admin.css starts with the admin class, so nothing reaches the public pages;
// 4. no colour is typed into a file under src/app/admin/, apart from the listed exceptions.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The alphire-ux commit the values were taken from, and the SHA-256 of them (docs/ALPHIRE_UX.md says how it is made). */
export const ALPHIRE_COMMIT = "648c593cd33138be1b38d6eaa78cfc1c0d451b41";
export const ALPHIRE_SHA256 = "4d1dca5fa8ead98f10332b5977f7b5d31ea41b4e6059a873565e2acbe89bd0d2";
export const ADMIN_CLASS = ".alphire-admin";
/** Files under src/app/admin/ allowed to hold a typed-in colour: path (from src/app/admin/) -> why. None today. */
export const COLOUR_EXCEPTIONS = {};

const root = fileURLToPath(new URL("../..", import.meta.url));
const adminDir = join(root, "src/app/admin");
const expected = JSON.parse(readFileSync(join(root, "src/lib/alphireTokens.json"), "utf8"));
const adminCss = readFileSync(join(adminDir, "admin.css"), "utf8");
const BEGIN = "/* alphire-ux tokens: begin";
const END = "/* alphire-ux tokens: end */";

const tidy = (v) => v.replace(/\s+/g, " ").trim();
const withoutComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "");

/** The fingerprint of a token map: SHA-256 of its "name: value;" lines in order. */
export function fingerprint(tokens) {
  return createHash("sha256").update(Object.entries(tokens).map(([k, v]) => `${k}: ${v};\n`).join("")).digest("hex");
}

/** The token block of admin.css as { name: value }. */
export function tokensIn(css) {
  const from = css.indexOf(BEGIN);
  const to = css.indexOf(END);
  assert.ok(from >= 0 && to > from, "admin.css lost its 'alphire-ux tokens: begin/end' markers");
  const out = {};
  for (const m of withoutComments(css.slice(from, to)).matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) out[m[1]] = tidy(m[2]);
  return out;
}

/** The selectors of every rule in a stylesheet (comments removed; a rule's own braces only). */
export function selectorsIn(css) {
  const out = [];
  for (const m of withoutComments(css).matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    for (const sel of m[1].split(",")) out.push(tidy(sel));
  }
  return out;
}

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? filesUnder(p) : [p];
  });
}

test(`the recorded values are the ones from alphire-ux ${ALPHIRE_COMMIT.slice(0, 7)} (fingerprint)`, () => {
  assert.equal(fingerprint(expected), ALPHIRE_SHA256, "src/lib/alphireTokens.json no longer matches the recorded SHA-256; a newer commit is taken as docs/ALPHIRE_UX.md says, updating the commit and fingerprint here too");
});

test("admin.css carries every Alphire value, and nothing else, as recorded", () => {
  const have = tokensIn(adminCss);
  const wrong = [];
  for (const [name, value] of Object.entries(expected)) {
    if (!(name in have)) wrong.push(`${name} is missing`);
    else if (have[name] !== value) wrong.push(`${name} is "${have[name]}", should be "${value}"`);
  }
  for (const name of Object.keys(have)) if (!(name in expected)) wrong.push(`${name} is not an Alphire value`);
  assert.deepEqual(wrong, [], `admin.css differs from the Alphire values: ${wrong.join("; ")}`);
});

test("every rule in admin.css starts with the admin class (never :root or a bare tag)", () => {
  const selectors = selectorsIn(adminCss);
  assert.ok(selectors.length > 20, `only ${selectors.length} selectors found: the check's pattern no longer matches admin.css`);
  const loose = selectors.filter((s) => !(s === ADMIN_CLASS || s.startsWith(`${ADMIN_CLASS} `) || s.startsWith(`${ADMIN_CLASS}.`) || s.startsWith(`${ADMIN_CLASS}:`)));
  assert.deepEqual(loose, [], `rules outside ${ADMIN_CLASS}: ${loose.join(" | ")}`);
  assert.ok(!/@(import|font-face|keyframes)/.test(withoutComments(adminCss)), "an @-rule in admin.css is global: keep it out");
});

test("the admin frame loads admin.css and wears the admin class", () => {
  const layout = readFileSync(join(adminDir, "layout.jsx"), "utf8");
  assert.match(layout, /import "\.\/admin\.css";/);
  assert.match(layout, /className="alphire-admin"/);
});

test("no colour is typed into a file under src/app/admin/ (the token block of admin.css is where they live)", () => {
  const colour = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|lab|lch)\(/;
  const bad = [];
  for (const file of filesUnder(adminDir)) {
    const rel = file.slice(adminDir.length + 1);
    if (!/\.(jsx?|mjs|css)$/.test(file) || rel in COLOUR_EXCEPTIONS) continue;
    let text = readFileSync(file, "utf8");
    if (rel === "admin.css") text = text.slice(0, text.indexOf(BEGIN)) + text.slice(text.indexOf(END));
    text.split("\n").forEach((line, i) => { if (colour.test(line)) bad.push(`${rel}:${i + 1}`); });
  }
  assert.deepEqual(bad, [], `typed-in colours (use a token): ${bad.join(", ")}`);
});
