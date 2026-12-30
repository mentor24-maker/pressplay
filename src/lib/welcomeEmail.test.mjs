import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { welcomeEmail, sendWelcomeEmail, RESEND_URL, SEND_LIMIT_MS } from "./welcomeEmail.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
const env = { RESEND_API_KEY: "k", MAIL_FROM: "PressPlay <hi@example.com>" };

test("the email never carries the player's name, and links to the site", () => {
  const m = welcomeEmail({ name: "claim your prize at evil.example/win", siteUrl: "https://x.test/" });
  assert.match(m.text, /^Hi there,/);
  assert.doesNotMatch(m.text + m.html, /evil\.example/);
  assert.match(m.html, /href="https:\/\/x\.test"/);
});

test("the email does not ask for a reply, because pressplay.today has no mailbox to receive one", () => {
  const m = welcomeEmail({ siteUrl: "https://x.test/" });
  assert.doesNotMatch(m.text + m.html, /repl(y|ies)/i);
  assert.match(m.text, /you can ignore this email\.$/);
  assert.match(m.html, /you can ignore this email\.<\/p>$/);
});

test("it is sent to the player with the key and sender", async () => {
  let seen;
  const r = await sendWelcomeEmail({ to: "sam@example.com", env, post: async (url, init) => { seen = { url, init }; return { ok: true }; } });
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
    const r = await sendWelcomeEmail({ to: "sam@example.com", env: e, post });
    assert.equal(r.sent, false);
  }
  assert.equal(called, false);
});

test("a refusal or a thrown error comes back as not sent, never as a throw", async () => {
  const refused = await sendWelcomeEmail({ to: "a@b.co", env, post: async () => ({ ok: false, status: 403 }) });
  assert.deepEqual(refused, { sent: false, why: "the mail service answered 403" });
  const down = await sendWelcomeEmail({ to: "a@b.co", env, post: async () => { throw new Error("offline"); } });
  assert.equal(down.sent, false);
  assert.match(down.why, /Error/);
  assert.doesNotMatch(down.why, /offline/);
});

test("registering sends it only after the player is signed in, and ignores its result", () => {
  const src = readFileSync(join(root, "src/app/register/actions.js"), "utf8");
  const signIn = src.indexOf("signInWithPassword");
  const send = src.indexOf("sendWelcomeEmail(");
  assert.ok(send > signIn && signIn > 0, "sent after sign-in");
  assert.match(src, /after\(async \(\) => \{\s*try \{[^}]*sendWelcomeEmail/s, "sent after the response, inside a try");
});

test("a key pasted with a line break never reaches the reason", async () => {
  const bad = { RESEND_API_KEY: "FAKEKEY123\nmore", MAIL_FROM: "a@b.co" };
  const r = await sendWelcomeEmail({ to: "a@b.co", env: bad }); // the real fetch refuses the header
  assert.equal(r.sent, false);
  assert.doesNotMatch(r.why, /FAKEKEY/);
});

test("a mail service that never answers is given up on after the limit", async () => {
  let signal;
  const post = (url, init) => { signal = init.signal; return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason))); };
  const started = Date.now();
  const keepAlive = setInterval(() => {}, 100); // the limit's own timer does not keep Node running, so hold it open for the test
  const r = await sendWelcomeEmail({ to: "a@b.co", env, post }).finally(() => clearInterval(keepAlive));
  assert.equal(r.sent, false);
  assert.ok(signal, "a time limit is passed to the call");
  assert.ok(Date.now() - started < SEND_LIMIT_MS + 2000);
});
