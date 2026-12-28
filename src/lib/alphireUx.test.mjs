// The admin follows the Alphire UX rules in PressPlay's own colours (PP-80, docs/ALPHIRE_UX.md):
// 1. the SHARED values (sizes, spacing) in src/lib/alphireTokens.json are the ones recorded from one alphire-ux commit (fingerprint below);
// 2. admin.css carries exactly those shared values, and a changed one is named in the failure;
// 3. the LOOK values (colours, font, corners) are PressPlay's own: every name has a value, and text is readable on its background (4.5 to 1);
// 4. every rule in admin.css starts with the admin class, so nothing reaches the public pages;
// 5. no colour is typed into a file under src/app/admin/, apart from the listed exceptions;
// 6. (PP-81) every admin <button> takes a kind, every box has a label, and each form still sends the fields it sent before.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The alphire-ux commit the shared values were taken from, and the SHA-256 of them (docs/ALPHIRE_UX.md says how it is made). */
export const ALPHIRE_COMMIT = "645b647abfc026788b9220ad39cb2d42da56ae8b";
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
  "--pod-from",
  "--pod-to",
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
  ["--ink-primary", "--pod-from"], ["--ink-primary", "--pod-to"], ["--ink-secondary", "--pod-from"], ["--ink-secondary", "--pod-to"],
  ["--link-ink", "--pod-from"], ["--link-ink", "--pod-to"], ["--ink-error", "--pod-from"], ["--ink-error", "--pod-to"],
  ["--border-strong", "--pod-from"], ["--border-strong", "--pod-to"],
  ["--ink-primary", "--bg-hover"], ["--message-success", "--bg-surface"], ["--message-error", "--bg-surface"], ["--message-info", "--bg-surface"],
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

/** Border colours that are not a box's outline: a filled button's edge is its own fill, and the open page's mark in the menu is a selection. */
const NOT_OUTLINES = /^--(btn-(blue|green|danger)|tab-selected)/;

test("no border is light grey: every outline and dividing line reaches 4.5 to 1 on every background (Alphire UX 2.7)", () => {
  const look = tokensIn(adminCss, LOOK_BEGIN, LOOK_END);
  const names = new Set(["--border-strong", "--btn-secondary-border", "--btn-secondary-hover-border", "--btn-secondary-disabled-border"]);
  for (const m of withoutComments(adminCss).matchAll(/[;{\s]border(?:-(?:top|right|bottom|left))?(?:-color)?\s*:([^;}]*)/g)) {
    for (const v of m[1].matchAll(/var\((--[a-z0-9-]+)/g)) if (!NOT_OUTLINES.test(v[1])) names.add(v[1]);
  }
  const pale = [];
  for (const name of names) for (const bg of ["--bg-page", "--bg-surface", "--bg-input", "--bg-hover", "--pod-from", "--pod-to"]) {
    const ratio = contrast(colourOf(name, look), colourOf(bg, look));
    if (ratio < 4.5) pale.push(`${name} on ${bg} is ${ratio.toFixed(2)} to 1`);
  }
  assert.deepEqual(pale, [], `borders too pale: ${pale.join("; ")}`);
});

test("an admin <hr> is drawn dark: a screen that uses one needs the admin.css rule that styles it (Alphire UX 2.7)", () => {
  const users = filesUnder(adminDir).filter((f) => /\.jsx$/.test(f) && /<hr[\s/>]/.test(readFileSync(f, "utf8")));
  if (!users.length) return;
  const rule = withoutComments(adminCss).match(/\.alphire-admin hr[^{]*\{([^}]*)\}/);
  assert.ok(rule, `${users.map((f) => f.slice(adminDir.length + 1)).join(", ")} draws an <hr> but admin.css has no ".alphire-admin hr" rule, so the browser paints it pale grey`);
  assert.match(rule[1], /border-top:\s*1px solid var\(--border-strong\)/, "the <hr> rule must draw a --border-strong line");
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

// ---- Buttons and boxes (PP-81, Alphire UX 3.1 and 6.1) ----

/** Every <tag ...> of the given names in JSX text, with its attribute text (braces and quotes inside attributes are followed, so `=>` does not end a tag). */
export function tagsIn(text, names) {
  const out = [];
  const re = new RegExp(`<(${names.join("|")})(?=[\\s/>])`, "g");
  let m;
  while ((m = re.exec(text))) {
    let i = m.index + m[0].length, depth = 0, quote = null;
    for (; i < text.length; i++) {
      const c = text[i];
      if (quote) { if (c === quote && text[i - 1] !== "\\") quote = null; continue; }
      if (depth === 0 && (c === '"' || c === "'")) { quote = c; continue; }
      if (c === "`") { quote = "`"; continue; }
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    out.push({ tag: m[1], start: m.index, attrs: text.slice(m.index + m[0].length, i) });
  }
  return out;
}

/** Where a tag is: "path:line". */
const where = (rel, text, at) => `${rel}:${text.slice(0, at).split("\n").length}`;
const jsxFiles = () => filesUnder(adminDir).filter((f) => f.endsWith(".jsx")).map((f) => [f.slice(adminDir.length + 1), readFileSync(f, "utf8")]);
/** Button classes an admin button may carry (Alphire UX 3.2 and 3.3). Anything else is a button with no kind. */
/** btn-icon (Alphire UX 3.8, PP-84) only squares a button for an icon with an aria-label; the button still takes a kind. */
export const BUTTON_CLASSES = ["btn", "btn-primary", "btn-save", "btn-danger", "btn-sm", "btn-icon"];
/** Controls drawn by a rule of their own, listed with the reason (Alphire UX 3.11): file -> why. */
export const BUTTON_EXCEPTIONS = {
  "AdminTable.jsx": "a table heading's sort button draws itself (8.7, PP-84); the Clear button beside the search is checked by src/lib/adminTables.test.mjs",
};

test("every admin button and button-looking link takes a kind: btn, plus at most one of btn-primary, btn-save, btn-danger", () => {
  const bad = [];
  let seen = 0;
  for (const [rel, text] of jsxFiles()) {
    if (rel in BUTTON_EXCEPTIONS) continue;
    for (const t of tagsIn(text, ["button"])) {
      seen++;
      const cls = /className=(?:"([^"]*)"|\{`([^`]*)`\})/.exec(t.attrs);
      const words = (cls?.[1] ?? cls?.[2] ?? "").replace(/\$\{[^}]*\}/g, "").split(/\s+/).filter(Boolean);
      const kinds = words.filter((w) => ["btn-primary", "btn-save", "btn-danger"].includes(w));
      if (!words.includes("btn") || words.some((w) => !BUTTON_CLASSES.includes(w)) || kinds.length > 1) bad.push(where(rel, text, t.start));
    }
  }
  assert.ok(seen > 20, `only ${seen} buttons found: the check's pattern no longer matches the admin screens`);
  assert.deepEqual(bad, [], `admin buttons with no kind (or a made-up one): ${bad.join(", ")}`);
});

test("a screen has at most one blue button, and the title row's New Game and New Page are blue", () => {
  const blue = jsxFiles().flatMap(([rel, text]) => [...text.matchAll(/btn-primary/g)].map(() => rel));
  const counts = blue.reduce((o, r) => ({ ...o, [r]: (o[r] || 0) + 1 }), {});
  assert.deepEqual(Object.entries(counts).filter(([, n]) => n > 1), [], "more than one btn-primary in a file");
  assert.match(readFileSync(join(adminDir, "games/page.jsx"), "utf8"), /className="btn btn-primary">New Game</);
  assert.match(readFileSync(join(adminDir, "pages/NewPageForm.jsx"), "utf8"), /<TitleRow title="Pages">\s*<button className="btn btn-primary"[^>]*>\{pending \? "Creating…" : "New Page"\}/);
});

test("Save, Publish, Approve and Publish, Record the Result and Send Invite are green; Retire, Remove Access and Remove are red; Unpublish, Hide and the rest are white", () => {
  const label = (rel, text) => {
    const found = {};
    for (const t of tagsIn(text, ["button"])) {
      const body = text.slice(t.start + t.tag.length + t.attrs.length + 2, text.indexOf("</button>", t.start));
      const kind = /btn-save/.test(t.attrs) ? "green" : /btn-danger/.test(t.attrs) ? "red" : /btn-primary/.test(t.attrs) ? "blue" : "white";
      for (const w of body.match(/"([A-Z][^"]*)"/g) || []) found[w.slice(1, -1)] = kind;
      if (/^\s*[A-Z][\w ,]*\s*$/.test(body)) found[body.trim()] = kind;
    }
    return found;
  };
  const all = Object.fromEntries(jsxFiles().map(([rel, text]) => [rel, label(rel, text)]));
  const want = (rel, name, kind) => assert.equal(all[rel][name], kind, `${rel}: "${name}" should be ${kind}`);
  want("today/PicksForm.jsx", "Save", "green");
  want("games/[id]/EditGameForm.jsx", "Save", "green");
  want("pages/[id]/PageEditor.jsx", "Save", "green");
  assert.match(readFileSync(join(adminDir, "pages/[id]/PageEditor.jsx"), "utf8"), /className=\{`btn \$\{page\.status === "published" \? "" : "btn-save"\}`\}/, "Publish is green, Unpublish white");
  want("pages/[id]/PageEditor.jsx", "Remove", "red");
  want("pages/[id]/PageEditor.jsx", "Add", "white");
  want("games/new/NewGameForm.jsx", "Save as Draft", "green");
  want("games/new/NewGameForm.jsx", "Remove", "red");
  want("games/new/NewGameForm.jsx", "Add a Choice", "white");
  want("games/GameButtons.jsx", "Record the Result", "green");
  want("users/UserForms.jsx", "Send Invite", "green");
  want("users/UserForms.jsx", "Remove Access", "red");
  want("users/UserForms.jsx", "Change", "white");
  assert.match(readFileSync(join(adminDir, "players/PlayerForms.jsx"), "utf8"), /className="btn btn-sm btn-icon btn-danger" aria-label=/, "a player's Remove is a red icon button with a name (3.8, PP-84)");
  want("players/PlayerForms.jsx", "Remove Player", "red"); // the dialog's go-ahead (PP-83)
  want("ConfirmDialog.jsx", "Cancel", "white");
  want("stories/StoryButtons.jsx", "Unhide", "white");
  want("stories/StoryButtons.jsx", "Hide", "white");
  const game = readFileSync(join(adminDir, "games/GameButtons.jsx"), "utf8");
  assert.match(game, /kind="btn-save" label=\{approve \? "Approve and Publish" : "Publish"\}/);
  assert.match(game, /kind="btn-danger" label="Retire"/);
  assert.match(game, /status=\{status\} label="Unpublish"/, "Unpublish takes no colour");
  assert.doesNotMatch(readFileSync(join(adminDir, "games/DraftNowButtons.jsx"), "utf8"), /btn-(save|danger|primary)/, "Draft Now buttons are white");
});

test("every box (input, list, text area) has a label wrapped around it; only hidden fields go without", () => {
  const bad = [];
  let seen = 0;
  for (const [rel, text] of jsxFiles()) {
    for (const t of tagsIn(text, ["input", "select", "textarea"])) {
      if (/type="hidden"/.test(t.attrs)) continue;
      seen++;
      const before = text.slice(0, t.start);
      const open = (before.match(/<label[\s>]/g) || []).length - (before.match(/<\/label>/g) || []).length;
      if (open < 1) bad.push(where(rel, text, t.start));
    }
  }
  assert.ok(seen > 25, `only ${seen} boxes found: the check's pattern no longer matches the admin screens`);
  assert.deepEqual(bad, [], `boxes with no label around them: ${bad.join(", ")}`);
});

test("no box is as wide as its screen: text boxes and lists take a width class (6.4), and no admin file sets a width inline", () => {
  const bad = [];
  for (const [rel, text] of jsxFiles()) {
    for (const t of tagsIn(text, ["input", "select", "textarea"])) {
      if (/type="(hidden|radio|checkbox)"/.test(t.attrs)) continue;
      if (/style=\{\{[^}]*width/.test(t.attrs)) bad.push(`${where(rel, text, t.start)} sets its own width`);
    }
  }
  assert.deepEqual(bad, []);
  for (const cls of ["w-number", "w-short", "w-long"]) assert.match(adminCss, new RegExp(`\\.${cls}:not\\(\\.public-look \\*\\) \\{ width: var\\(--field-w-${cls.slice(2)}\\)`), `${cls} lost its shared width`);
});

test("admin.css draws the four button kinds and two sizes, each with a hover and a disabled look", () => {
  for (const kind of ["btn", "btn-primary", "btn-save", "btn-danger"]) {
    assert.ok(adminCss.includes(`.alphire-admin .${kind}:not(.public-look *):hover`), `${kind} has no hover`);
    assert.ok(adminCss.includes(`.alphire-admin .${kind}:not(.public-look *):disabled`), `${kind} has no disabled look`);
  }
  assert.match(adminCss, /\.btn-sm:not\(\.public-look \*\) \{\s*min-height: var\(--btn-height-sm\)/);
  assert.doesNotMatch(withoutComments(adminCss), /opacity\s*:/, "disabled is a colour, never a fade (3.5)");
});

test("each admin form sends exactly the fields it sent before PP-81", () => {
  const baseline = JSON.parse(readFileSync(join(root, "src/lib/adminFormFields.json"), "utf8"));
  const now = {};
  for (const [rel, text] of jsxFiles()) {
    const names = [];
    for (const t of tagsIn(text, ["input", "select", "textarea", "button"])) {
      const m = /(?:^|\s)name=(?:"([^"]*)"|\{((?:[^{}]|\{[^{}]*\})*)\})/.exec(t.attrs);
      if (m) names.push(m[1] ?? "{" + m[2] + "}");
    }
    if (names.length) now[rel] = names;
  }
  assert.deepEqual(Object.keys(now).sort(), Object.keys(baseline).sort());
  for (const rel of Object.keys(baseline)) assert.deepEqual([...now[rel]].sort(), [...baseline[rel]].sort(), `${rel} sends different fields`);
});

test("a refused save keeps what was typed, and the page editor blocks Publish while there are unsaved changes", () => {
  const read = (f) => readFileSync(join(adminDir, f), "utf8");
  assert.match(read("today/PicksForm.jsx"), /const values = state\?\.values \|\| initial;/);
  assert.match(read("today/PicksForm.jsx"), /key=\{state\?\.nonce \|\| "saved"\}/);
  assert.match(read("pages/NewPageForm.jsx"), /defaultValue=\{state\?\.values\?\.title \|\| ""\}/);
  assert.match(read("pages/NewPageForm.jsx"), /defaultValue=\{state\?\.values\?\.slug \|\| ""\}/);
  assert.match(read("pages/NewPageForm.jsx"), /key=\{state\?\.nonce\}/);
  assert.match(read("games/[id]/EditGameForm.jsx"), /<Fields key=\{state\?\.nonce\} [^>]*values=\{state\?\.values\}/);
  assert.match(read("games/new/NewGameForm.jsx"), /e\.preventDefault\(\);/);
  assert.match(read("games/new/NewGameForm.jsx"), /JSON\.stringify\(\{ kind, title, questions \}\)/);
  assert.match(read("pages/[id]/PageEditor.jsx"), /disabled=\{changing \|\| dirty\}/);
});

test("Publish on the game edit page is off while the form holds unsaved changes (PP-118)", () => {
  const read = (f) => readFileSync(join(adminDir, f), "utf8");
  assert.match(read("games/[id]/page.jsx"), /<UnsavedProvider>[\s\S]*<EditGameForm[\s\S]*<GameButtons[\s\S]*<\/UnsavedProvider>/);
  assert.match(read("games/[id]/EditGameForm.jsx"), /setUnsaved\(formIsDirty\(form\.current\)\)/);
  assert.match(read("games/[id]/EditGameForm.jsx"), /type="radio"[^>]*data-saved=/);
  assert.match(read("games/GameButtons.jsx"), /<GameForm action=\{publishAction\} blocked=\{unsaved\}/);
  assert.match(read("games/GameButtons.jsx"), /disabled=\{pending \|\| blocked\}/);
  assert.match(read("games/GameButtons.jsx"), /open=\{asking && !blocked\}/);
});

test("each right-answer radio names its option, so a screen reader can tell them apart (PP-81)", () => {
  const read = (f) => readFileSync(join(adminDir, f), "utf8");
  assert.match(read("games/[id]/EditGameForm.jsx"), /type="radio"[^>]*aria-label=\{`Right Answer: Option \$\{j \+ 1\}`\}/);
  assert.match(read("games/new/NewGameForm.jsx"), /type="radio".*aria-label=\{`Right Answer: Choice \$\{j \+ 1\}`\}/);
});

test("admin section headings use the admin font (PP-81)", () => {
  const css = readFileSync(join(adminDir, "admin.css"), "utf8");
  for (const h of ["h2", "h3"]) {
    const m = new RegExp(`\\.alphire-admin ${h}:not\\(\\.public-look \\*\\) \\{([^}]*)\\}`).exec(css);
    assert.ok(m && /font-family:\s*var\(--font-sans\)/.test(m[1]), `${h} must set font-family: var(--font-sans)`);
  }
});

// ---- The audit (PP-85, docs/ALPHIRE_UX.md "Rule by rule") ----

/** Admin files allowed a style="" or style={{}} attribute: path (from src/app/admin/) -> why. None today (Alphire UX 8.9, 2.1). */
export const STYLE_EXCEPTIONS = {};

test("no admin file carries a style attribute (8.9), apart from the listed exceptions", () => {
  const bad = [];
  for (const [rel, text] of jsxFiles()) {
    if (rel in STYLE_EXCEPTIONS) continue;
    for (const t of tagsIn(text, ["[a-zA-Z][a-zA-Z0-9.]*"])) if (/(^|\s)style=/.test(t.attrs)) bad.push(where(rel, text, t.start));
  }
  assert.deepEqual(bad, [], `style attributes (use a class in admin.css): ${bad.join(", ")}`);
});

test("admin.css has no !important (10.2), no opacity fade (3.5) and no @media that is the only home of a layout (10.4)", () => {
  const noComments = adminCss.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(noComments, /!important/);
  assert.doesNotMatch(noComments, /\bopacity\s*:/);
  assert.doesNotMatch(noComments, /@media/, "a @media rule needs a base layout first and a listed reason (10.4)");
});

test("a filter bar is one row and never wraps (8.10), and Search keeps room for 16 characters", () => {
  const m = /\.alphire-admin \.table-tools \{([^}]*)\}/.exec(adminCss);
  assert.ok(m, ".table-tools rule missing");
  assert.match(m[1], /flex-wrap:\s*nowrap/);
  assert.match(adminCss, /\.table-tools input\[type="search"\][^{]*\{[^}]*min-width:\s*calc\(16ch/);
});

test("every screen has one title row and at most one line under it (4.1, 4.3): a note is one sentence of 150 characters or fewer", () => {
  for (const [rel, text] of jsxFiles()) {
    if (/<h1[\s>]/.test(text) && rel !== "TitleRow.jsx" && rel !== "pages/[id]/preview/page.jsx") assert.fail(`${rel} draws its own <h1>: use TitleRow`);
    for (const m of text.matchAll(/note="([^"]*)"/g)) {
      assert.ok(m[1].length <= 150, `${rel}: note is ${m[1].length} characters`);
      assert.doesNotMatch(m[1].replace(/\b(e\.g|i\.e)\./g, ""), /[.!?]\s+\S/, `${rel}: note is more than one sentence`);
    }
    // A note written as a template, note={`...${value}...`}: each ${...} (braces matched) counts as 12 characters, the most a number of hours or a count takes; a longer one is worded as plain text instead.
    for (const m of text.matchAll(/note=\{`/g)) {
      let i = m.index + m[0].length, out = "";
      for (let depth = 0; i < text.length; i++) {
        const c = text[i];
        if (depth === 0 && c === "`") break;
        if (depth === 0 && c === "$" && text[i + 1] === "{") { depth = 1; i++; out += "x".repeat(12); continue; }
        if (depth > 0) { if (c === "{") depth++; else if (c === "}") depth--; continue; }
        out += c;
      }
      assert.ok(out.length <= 150, `${rel}: note is about ${out.length} characters`);
      assert.doesNotMatch(out.replace(/\b(e\.g|i\.e)\./g, ""), /[.!?]\s+\S/, `${rel}: note is more than one sentence`);
    }
  }
});

test("the remove dialog and a held error wrap their text, and a row's own form never sets nowrap for everything inside it (8.5, PP-85)", () => {
  const rule = (sel) => new RegExp("\\.alphire-admin " + sel.replace(/[.]/g, "\\.") + " \\{([^}]*)\\}").exec(adminCss)?.[1] ?? "";
  assert.doesNotMatch(rule(".row-form"), /white-space:\s*nowrap/, ".row-form must not set nowrap: the dialog and the held error inside it would inherit it");
  assert.match(rule(".admin-dialog"), /white-space:\s*normal/);
  assert.match(rule(".admin-held-error"), /white-space:\s*normal/);
  // A readable floor: without it the message is as narrow as the buttons above it, a word a line (PP-85, third review).
  assert.match(rule(".admin-held-error"), /min-width:\s*max\(100%,\s*12rem\)/);
  // Forms sharing one row are laid out as one row, and an error from either drops under all of them.
  assert.match(adminCss, /\.alphire-admin \.row-actions > \.row-form,\s*\.alphire-admin \.btn-row > form \{[^}]*display:\s*contents/);
  assert.match(adminCss, /\.alphire-admin \.row-actions \.admin-held-error,\s*\.alphire-admin \.btn-row \.admin-held-error \{[^}]*order:\s*99/);
  assert.match(rule(".row-form .btn"), /white-space:\s*nowrap/);
});
