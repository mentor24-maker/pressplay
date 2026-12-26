// The admin's one confirm dialog (PP-83, Alphire UX 9.1 to 9.3): no browser pop-ups, every removal asks first, the server refuses an unconfirmed one.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const adminDir = fileURLToPath(new URL("../app/admin/", import.meta.url));
const read = (f) => readFileSync(join(adminDir, f), "utf8");
const filesUnder = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? filesUnder(p) : [p];
});
const noComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("no confirm(, alert( or prompt( is left anywhere under src/app/admin/", () => {
  const bad = [];
  for (const f of filesUnder(adminDir)) {
    if (!/\.(jsx?|mjs)$/.test(f)) continue;
    if (/(?<![\w.])(?:window\.)?(?:confirm|alert|prompt)\s*\(/.test(noComments(readFileSync(f, "utf8")))) bad.push(f.slice(adminDir.length));
  }
  assert.deepEqual(bad, [], `browser pop-ups in: ${bad.join(", ")}`);
});

test("the dialog is the browser's modal <dialog> with a corner ×, a Cancel and Escape, and puts the keyboard on Cancel", () => {
  const src = read("ConfirmDialog.jsx");
  assert.match(src, /<dialog /);
  assert.match(src, /\.showModal\(\)/, "modal: the keyboard stays inside and goes back to the opener");
  assert.match(src, /aria-label="Close">×</);
  assert.match(src, />Cancel</);
  assert.match(src, /onClose=\{onClose\}/, "Escape closes it through the dialog's own close event");
  assert.match(src, /aria-labelledby/);
});

test("the dialog is as wide as its content, never a fixed width, with text no wider than 56ch (9.1)", () => {
  const css = noComments(read("admin.css"));
  const rule = /\.alphire-admin \.admin-dialog \{([^}]*)\}/.exec(css)?.[1] || "";
  assert.match(rule, /width: max-content/);
  assert.match(rule, /min-width: min\(\d+px, 100%\)/);
  assert.match(rule, /max-width: min\(75vw, 100%\)/);
  assert.match(rule, /background: var\(--bg-surface\)/, "9.3");
  assert.doesNotMatch(rule, /overflow/, "a form in a dialog never scrolls (9.2)");
  assert.match(css, /\.admin-dialog-body \{[^}]*max-width: 56ch/);
});

test("every question names the thing and says what will happen, and the go-ahead is the right colour (3.9)", () => {
  const game = read("games/GameButtons.jsx");
  assert.match(game, /title: `Approve and publish \$\{named\}\?`[^}]*invented headline[^}]*goAhead: "Approve and Publish", goAheadKind: "btn-save"/, "the satire question still says every invented headline has been read");
  assert.match(game, /title: `Unpublish \$\{named\}\?`[^}]*goAheadKind: "btn-primary"/);
  assert.match(game, /title: `Retire \$\{named\}\?`[^}]*goAheadKind: "btn-danger"/);
  assert.match(game, /ask=\{approve \? \{/, "Publish on a game that needs no approval does not ask");
  const player = read("players/PlayerForms.jsx");
  assert.match(player, /title=\{`Remove \$\{who \|\| "this player"\}\?`\}/);
  assert.match(player, /className="btn btn-danger"[^>]*>Remove Player</);
  const users = read("users/UserForms.jsx");
  assert.match(users, /title=\{`Remove access for \$\{who \|\| "this person"\}\?`\}/);
  assert.match(users, /className="btn btn-danger"[^>]*>Remove Access</);
});

test("Cancel, × and Escape change nothing: the trigger buttons never submit, only the go-ahead does", () => {
  const game = read("games/GameButtons.jsx");
  assert.match(game, /type=\{ask \? "button" : "submit"\}/);
  assert.match(read("users/UserForms.jsx"), /<button ref=\{opener\} type="button" className="btn btn-sm btn-icon btn-danger"[^>]*onClick=\{\(\) => setAsking\(true\)\}/);
  assert.match(read("players/PlayerForms.jsx"), /<button type="button" className="btn btn-sm btn-icon btn-danger"[^>]*onClick=\{\(e\) => \{ remember\(e\); setAsking\(true\); \}\}/);
  // The confirm field is in the form only while the question is open.
  assert.match(read("players/PlayerForms.jsx"), /\{asking && <input type="hidden" name="confirm" value="yes" \/>\}/);
  assert.match(read("users/UserForms.jsx"), /\{asking && <input type="hidden" name="confirm" value="yes" \/>\}/);
});

test("the server refuses Remove Access that was not confirmed, as it does a player's removal", () => {
  const users = read("users/actions.js");
  const remove = /export async function removeAccess[\s\S]*?\n}/.exec(users)[0];
  assert.match(remove, /formData\.get\("confirm"\) !== "yes"\) return \{ error: "Confirm the removal first\." \}/);
  assert.ok(remove.indexOf("confirm") < remove.indexOf("change("), "the check comes before anything is changed");
  assert.match(read("players/actions.js"), /action === "remove" && formData\.get\("confirm"\) !== "yes"/);
});

test("every game question names the game number, since daily games share one title (review of PP-83)", () => {
  const game = read("games/GameButtons.jsx");
  assert.match(game, /const subject = title \? `Game \$\{id\} "\$\{title\}"` : `Game \$\{id\}`;\s*const named = subject;/);
});

test("Remove Access sends the person's id, never their email, and the page looks the email up itself", () => {
  const remove = /export async function removeAccess[\s\S]*?\n}/.exec(read("users/actions.js"))[0];
  assert.match(remove, /uid=\$\{encodeURIComponent\(/);
  assert.doesNotMatch(remove, /who=|result\.who/);
  const page = read("users/page.jsx");
  assert.match(page, /accounts\.get\(uid\)\?\.email/);
  assert.doesNotMatch(page, /sp\??\.who/, "words from the address are never shown");
  assert.match(read("MessageStrip.jsx"), /\[param, "uid"\]/);
});

test("a long heading shrinks and wraps so the × never leaves the dialog (9.2, 10.3)", () => {
  const css = noComments(read("admin.css"));
  const rule = /\.admin-dialog-head h2 \{([^}]*)\}/.exec(css)?.[1] || "";
  assert.match(rule, /min-width: 0/);
  assert.match(rule, /overflow-wrap: anywhere/);
});

test("the keyboard goes back to the opening button after the step, where the button is still there", () => {
  assert.match(read("ConfirmDialog.jsx"), /export function useReturnFocus\(pending\)/);
  for (const f of ["games/GameButtons.jsx", "players/PlayerForms.jsx", "users/UserForms.jsx"]) {
    const t = read(f);
    assert.match(t, /useReturnFocus\(pending\)/, f);
    if (f !== "players/PlayerForms.jsx") assert.match(t, /ref=\{opener\}/, f);
  }
});

test("on Players the keyboard goes back to the button that started the step, never to Remove after Block or Unblock", () => {
  const t = read("players/PlayerForms.jsx");
  assert.doesNotMatch(t, /ref=\{opener\}/, "no one button owns the return");
  assert.match(t, /const remember = \(e\) => \{ opener\.current = e\.currentTarget; \}/);
  const block = /<button[^>]*value=\{blocked \? "unblock" : "block"\}[^>]*>/.exec(t)?.[0] || "";
  assert.match(block, /onClick=\{remember\}/);
  const remove = /<button type="button" className="btn btn-sm btn-icon btn-danger"[^\n]*<\/button>/.exec(t)?.[0] || "";
  assert.match(remove, /remember\(e\)/);
});
