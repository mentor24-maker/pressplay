// The admin follows the Alphire UX rules in PressPlay's own colours (PP-80, docs/ALPHIRE_UX.md):
// 1. the SHARED values (sizes, spacing) in src/lib/alphireTokens.json are the ones recorded from one alphire-ux commit (fingerprint below);
// 2. admin.css carries exactly those shared values, and a changed one is named in the failure;
// 3. the LOOK values (colours, font, corners) are PressPlay's own: every name has a value, and text is readable on its background (4.5 to 1);
// 4. every rule in admin.css starts with the admin class, so nothing reaches the public pages;
// 5. no colour is typed into a file under src/app/admin/, apart from the listed exceptions.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The alphire-ux commit the shared values were taken from, and the SHA-256 of them (docs/ALPHIRE_UX.md says how it is made). */
export const ALPHIRE_COMMIT = "648c593cd33138be1b38d6eaa78cfc1c0d451b41";
export const ALPHIRE_SHA256 = "28cdbcdb4f4adce3aba5e7020130406829c1603a11b9fbd6aae36280e34d3452";
export const ADMIN_CLASS = ".alphire-admin";
/** Files under src/app/admin/ allowed to hold a typed-in colour: path (from src/app/admin/) -> why. None today. */
export const COLOUR_EXCEPTIONS = {};
/** Every look name the admin must give a value (the names come from alphire-ux; the values are PressPlay's). */
export const LOOK_NAMES = [
  "--font-sans",
  "--font-mono",
  "--ink-primary",
  "--ink-secondary",
  "--ink-muted",
  "--ink-warning",
  "--ink-error",
  "--link-ink",
  "--border-light",
  "--border-strong",
  "--border-black",
  "--bg-page",
  "--bg-surface",
  "--bg-input",
  "--bg-hover",
  "--status-ok",
  "--status-ok-bg",
  "--status-ok-ink",
  "--status-warn",
  "--status-warn-bg",
  "--status-warn-ink",
  "--focus-ring-color",
  "--tab-selected",
  "--mark-bg",
  "--btn-text",
  "--btn-green",
  "--btn-green-hover",
  "--btn-green-disabled",
  "--btn-blue",
  "--btn-blue-hover",
  "--btn-blue-disabled",
  "--btn-danger-flat",
  "--btn-danger-flat-hover",
  "--btn-danger-flat-disabled",
  "--btn-secondary-bg",
  "--btn-secondary-ink",
  "--btn-secondary-border",
  "--btn-secondary-hover-bg",
  "--btn-secondary-hover-border",
  "--btn-secondary-disabled-ink",
  "--btn-secondary-disabled-border",
  "--message-success",
  "--message-error",
  "--message-info",
  "--table-head-bg",
  "--table-head-ink",
  "--table-filter-bg",
  "--table-filter-ink",
  "--radius-sm",
  "--radius-input",
  "--radius-btn",
  "--radius-container",
  "--radius-pill",
];
/** Text on its background: [text, background]. Each pair must reach 4.5 to 1 (WCAG AA). */
export const TEXT_PAIRS = [
  ["--ink-primary", "--bg-page"], ["--ink-primary", "--bg-surface"], ["--ink-primary", "--bg-input"], ["--ink-primary", "--bg-hover"],
  ["--ink-secondary", "--bg-page"], ["--ink-secondary", "--bg-surface"], ["--ink-secondary", "--bg-hover"],
  ["--ink-muted", "--bg-page"], ["--ink-muted", "--bg-surface"], ["--ink-muted", "--bg-hover"],
  ["--ink-warning", "--bg-page"], ["--ink-warning", "--bg-surface"], ["--ink-error", "--bg-page"], ["--ink-error", "--bg-surface"],
  ["--link-ink", "--bg-page"], ["--link-ink", "--bg-surface"], ["--link-ink", "--bg-hover"],
  ["--btn-text", "--btn-green"], ["--btn-text", "--btn-green-hover"], ["--btn-text", "--btn-blue"], ["--btn-text", "--btn-blue-hover"],
  ["--btn-text", "--btn-danger-flat"], ["--btn-text", "--btn-danger-flat-hover"],
  ["--btn-secondary-ink", "--btn-secondary-bg"], ["--btn-secondary-ink", "--btn-secondary-hover-bg"],
  ["--status-ok-ink", "--status-ok-bg"], ["--status-warn-ink", "--status-warn-bg"],
  ["--table-head-ink", "--table-head-bg"], ["--table-filter-ink", "--table-filter-bg"],
  ["--message-success", "--bg-surface"], ["--message-error", "--bg-surface"], ["--message-info", "--bg-surface"],
];

const root = fileURLToPath(new URL("../..", import.meta.url));
const adminDir = join(root, "src/app/admin");
const expected = JSON.parse(readFileSync(join(root, "src/lib/alphireTokens.json"), "utf8"));
const adminCss = readFileSync(join(adminDir, "admin.css"), "utf8");
const BEGIN = "/* alphire-ux tokens: begin";
const END = "/* alphire-ux tokens: end */";
const LOOK_BEGIN = "/* PressPlay look: begin";
const LOOK_END = "/* PressPlay look: end */";
const globalsCss = readFileSync(join(root, "src/app/globals.css"), "utf8");

const tidy = (v) => v.replace(/\s+/g, " ").trim();
const withoutComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "");

/** The fingerprint of a token map: SHA-256 of its "name: value;" lines in order. */
export function fingerprint(tokens) {
  return createHash("sha256").update(Object.entries(tokens).map(([k, v]) => `${k}: ${v};\n`).join("")).digest("hex");
}

/** A marked block of admin.css as { name: value } (the shared block by default, the look block with its markers). */
export function tokensIn(css, begin = BEGIN, end = END) {
  const from = css.indexOf(begin);
  const to = css.indexOf(end);
  assert.ok(from >= 0 && to > from, `admin.css lost its '${begin}' ... '${end}' markers`);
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

/** Contrast ratio of two #rrggbb colours (WCAG 2). */
export function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** A look value as a #rrggbb colour: var(--x) is followed through the look block, then the public palette in globals.css. */
export function colourOf(name, look, seen = []) {
  assert.ok(!seen.includes(name), `${name} points round in a circle`);
  const value = look[name] ?? globalsCss.match(new RegExp(`${name}\\s*:\\s*([^;}]+)`))?.[1]?.trim();
  assert.ok(value, `${name} has no value (neither in the PressPlay look block nor in globals.css)`);
  const ref = value.match(/^var\((--[a-z0-9-]+)\)$/);
  if (ref) return colourOf(ref[1], look, [...seen, name]);
  assert.match(value, /^#[0-9a-fA-F]{6}$/, `${name} is "${value}": use a #rrggbb colour or a var() of one`);
  return value;
}

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? filesUnder(p) : [p];
  });
}

test(`the shared values are the ones from alphire-ux ${ALPHIRE_COMMIT.slice(0, 7)} (fingerprint)`, () => {
  assert.equal(fingerprint(expected), ALPHIRE_SHA256, "src/lib/alphireTokens.json no longer matches the recorded SHA-256; a newer commit is taken as docs/ALPHIRE_UX.md says, updating the commit and fingerprint here too");
});

test("admin.css carries every shared Alphire value, and nothing else, as recorded", () => {
  const have = tokensIn(adminCss);
  const wrong = [];
  for (const [name, value] of Object.entries(expected)) {
    if (!(name in have)) wrong.push(`${name} is missing`);
    else if (have[name] !== value) wrong.push(`${name} is "${have[name]}", should be "${value}"`);
  }
  for (const name of Object.keys(have)) if (!(name in expected)) wrong.push(`${name} is not a shared Alphire value (look values go in the PressPlay look block)`);
  assert.deepEqual(wrong, [], `admin.css differs from the shared Alphire values: ${wrong.join("; ")}`);
});

test("every look name has a value in the PressPlay look block, and no value is a shared one", () => {
  const look = tokensIn(adminCss, LOOK_BEGIN, LOOK_END);
  const wrong = [];
  for (const name of LOOK_NAMES) if (!look[name]) wrong.push(`${name} has no value`);
  for (const name of Object.keys(look)) {
    if (!LOOK_NAMES.includes(name)) wrong.push(`${name} is not a look name`);
    if (name in expected) wrong.push(`${name} is a shared value`);
  }
  assert.deepEqual(wrong, [], `the look block is incomplete: ${wrong.join("; ")}`);
});

test("text is readable on its background everywhere in the look (at least 4.5 to 1)", () => {
  const look = tokensIn(adminCss, LOOK_BEGIN, LOOK_END);
  const poor = [];
  for (const [fg, bg] of TEXT_PAIRS) {
    const ratio = contrast(colourOf(fg, look), colourOf(bg, look));
    if (ratio < 4.5) poor.push(`${fg} on ${bg} is ${ratio.toFixed(2)} to 1`);
  }
  assert.deepEqual(poor, [], `unreadable text pairs: ${poor.join("; ")}`);
});

test("the contrast check itself measures correctly", () => {
  assert.ok(Math.abs(contrast("#ffffff", "#000000") - 21) < 0.01);
  assert.ok(Math.abs(contrast("#165DFF", "#E9EEFF") - 4.49) < 0.05, "the known too-pale pair stays under 4.5");
  assert.ok(contrast("#ffffff", "#165DFF") > 5);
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

test("no colour is typed into a file under src/app/admin/ (the look block of admin.css is where they live)", () => {
  const colour = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|lab|lch)\(/;
  const bad = [];
  for (const file of filesUnder(adminDir)) {
    const rel = file.slice(adminDir.length + 1);
    if (!/\.(jsx?|mjs|css)$/.test(file) || rel in COLOUR_EXCEPTIONS) continue;
    let text = readFileSync(file, "utf8");
    if (rel === "admin.css") {
      const blank = (t, from, to) => t.slice(0, t.indexOf(from)) + t.slice(t.indexOf(to));
      text = blank(blank(text, BEGIN, END), LOOK_BEGIN, LOOK_END);
    }
    text.split("\n").forEach((line, i) => { if (colour.test(line)) bad.push(`${rel}:${i + 1}`); });
  }
  assert.deepEqual(bad, [], `typed-in colours (use a token): ${bad.join(", ")}`);
});
