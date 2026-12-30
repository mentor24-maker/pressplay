import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { welcomeEmail, sendWelcomeEmail, RESEND_URL } from "./welcomeEmail.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
const env = { RESEND_API_KEY: "k", MAIL_FROM: "PressPlay <hi@example.com>" };

test("the email greets the player by name and escapes it in the HTML", () => {
  const m = welcomeEmail({ name: "<b>Sam</b>", siteUrl: "https://x.test/" });
  assert.match(m.text, /Hi <b>Sam<\/b>,/);
  assert.match(m.html, /Hi &lt;b&gt;Sam&lt;\/b&gt;,/);
  assert.doesNotMatch(m.html, /<b>Sam/);
  assert.match(m.html, /href="https:\/\/x\.test"/);
});

test("it is sent to the player with the key and sender", async () => {
  let seen;
  const r = await sendWelcomeEmail({ to: "sam@example.com", name: "Sam", env, post: async (url, init) => { seen = { url, init }; return { ok: true }; } });
  assert.deepEqual(r, { sent: true });
  assert.equal(seen.url, RESEND_URL);
  assert.equal(seen.init.headers.Authorization, "Bearer k");
  const body = JSON.parse(seen.init.body);
  assert.deepEqual(body.to, ["sam@example.com"]);
  assert.equal(body.from, env.MAIL_FROM);
});

test("without the settings nothing is sent and nothing throws", async () => {
  let called = false;
  const post = async () => { called = true; return { ok: true }; };
  for (const e of [{}, { RESEND_API_KEY: "k" }, { MAIL_FROM: "a@b.c" }]) {
    const r = await sendWelcomeEmail({ to: "sam@example.com", name: "Sam", env: e, post });
    assert.equal(r.sent, false);
  }
  assert.equal(called, false);
});

test("a refusal or a thrown error comes back as not sent, never as a throw", async () => {
  const refused = await sendWelcomeEmail({ to: "a@b.co", name: "A", env, post: async () => ({ ok: false, status: 403 }) });
  assert.deepEqual(refused, { sent: false, why: "the mail service answered 403" });
  const down = await sendWelcomeEmail({ to: "a@b.co", name: "A", env, post: async () => { throw new Error("offline"); } });
  assert.equal(down.sent, false);
  assert.match(down.why, /offline/);
});

test("registering sends it only after the player is signed in, and ignores its result", () => {
  const src = readFileSync(join(root, "src/app/register/actions.js"), "utf8");
  const signIn = src.indexOf("signInWithPassword");
  const send = src.indexOf("sendWelcomeEmail(");
  assert.ok(send > signIn && signIn > 0, "sent after sign-in");
  assert.match(src, /try \{[^}]*sendWelcomeEmail/s);
});
