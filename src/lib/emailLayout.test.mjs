import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resetPasswordTemplate, inviteTemplate, welcomeLayout, renderEmail, contrast, COLORS, LOGO_URL, RESET_LINK, INVITE_LINK } from "./emailLayout.js";
import { welcomeEmail } from "./welcomeEmail.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (f) => readFileSync(join(root, f), "utf8");

test("the reset button's link is exactly the one /reset-password reads", () => {
  assert.equal(RESET_LINK, "{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery");
  assert.ok(resetPasswordTemplate().includes(`href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery"`));
  assert.ok(read("supabase/email-templates/reset-password.html").includes(`href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery"`));
});

test("the invite button's link is exactly the one /admin/register reads", () => {
  assert.equal(INVITE_LINK, "{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=invite");
  assert.ok(read("supabase/email-templates/invite.html").includes(`href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=invite"`));
});

test("the template files are the shared layout, so a drifted file fails here (run: node scripts/write-email-templates.mjs)", () => {
  assert.equal(read("supabase/email-templates/reset-password.html"), resetPasswordTemplate() + "\n");
  assert.equal(read("supabase/email-templates/invite.html"), inviteTemplate() + "\n");
});

test("every email has the logo with alt text and a size, one button, the footer, and no scripts or web fonts", () => {
  const all = [welcomeLayout({ siteUrl: "https://x.test" }), resetPasswordTemplate(), inviteTemplate()];
  for (const h of all) {
    assert.ok(h.includes(`<img src="${LOGO_URL}" width="240" height="76" alt="PressPlay Today"`));
    assert.equal((h.match(/<a /g) || []).length, 1, "one button");
    assert.ok(h.includes("PressPlay Today, a daily news quiz"));
    assert.ok(h.includes(COLORS.blue) && h.includes(COLORS.navy) && h.includes(COLORS.panel));
    assert.doesNotMatch(h, /<script|@font-face|<link|\.svg/i);
    assert.match(h, /name="viewport"/);
    assert.match(h, /max-width:560px/);
  }
});

test("the logo's PNG copy exists and is a PNG", () => {
  const png = readFileSync(join(root, "public/email-logo.png"));
  assert.equal(png.subarray(1, 4).toString(), "PNG");
});

test("text and button colours meet 4.5 to 1", () => {
  assert.ok(contrast(COLORS.white, COLORS.blue) >= 4.5, "button text");
  assert.ok(contrast(COLORS.navy, COLORS.white) >= 4.5);
  assert.ok(contrast(COLORS.muted, COLORS.white) >= 4.5);
  assert.ok(contrast(COLORS.muted, COLORS.panel) >= 4.5);
});

test("the reset wording suits a forgotten password and a staff offer, and both say what to do if unexpected", () => {
  const r = resetPasswordTemplate();
  assert.doesNotMatch(r, /forgot|forgotten|staff|invite/i);
  assert.match(r, /If you did not expect this email, you can ignore it/);
  assert.match(inviteTemplate(), /If you did not expect this invitation, you can ignore this email/);
});

test("the welcome email keeps its promises: no name, no reply, plain text, ignore line", () => {
  const m = welcomeEmail({ name: "evil.example/win", siteUrl: "https://x.test/" });
  assert.doesNotMatch(m.text + m.html, /evil\.example|repl(y|ies)/i);
  assert.match(m.text, /you can ignore this email\.$/);
  assert.match(m.html, /you can ignore this email\./);
  assert.match(m.html, /href="https:\/\/x\.test"/);
  assert.match(m.html, />Play now</);
});

test("text is escaped and a welcome email with no site address has no button", () => {
  const h = renderEmail({ title: "t", heading: "<b>x</b>", paragraphs: ["a & b"], footer: "f" });
  assert.ok(h.includes("&lt;b&gt;x&lt;/b&gt;") && h.includes("a &amp; b"));
  assert.doesNotMatch(welcomeLayout({ siteUrl: "" }), /<a /);
});

test("everything in the card is centered in all three emails (PP-146)", () => {
  for (const html of [welcomeLayout({ siteUrl: "https://app.pressplay.today" }), resetPasswordTemplate(), inviteTemplate()]) {
    assert.match(html, /<td align="center" style="padding:32px 28px;text-align:center;">/); // the card's cell: logo, heading, text
    assert.match(html, /<img [^>]*margin:0 auto 24px;/);
    assert.match(html, /<table [^>]*align="center" style="margin:8px auto 20px;">/); // the button
    assert.doesNotMatch(html, /text-align:left|align="left"/);
  }
});
