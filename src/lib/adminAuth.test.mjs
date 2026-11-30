import { test } from "node:test";
import assert from "node:assert/strict";
import { adminRefusal } from "./adminAuth.js";

// A made-up value: no real secret belongs in a test.
const SECRET = "made-up-admin-secret";
const basic = (user, pass) => `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;

test("adminAuth: 503 naming the setting when ADMIN_SECRET is not set", () => {
  for (const secret of [undefined, ""]) {
    const r = adminRefusal(secret, basic("admin", SECRET));
    assert.equal(r.status, 503);
    assert.match(r.body, /ADMIN_SECRET is not set/);
  }
});

test("adminAuth: 401 with a Basic password prompt when the header is missing", () => {
  const r = adminRefusal(SECRET, null);
  assert.equal(r.status, 401);
  assert.equal(r.headers["WWW-Authenticate"], 'Basic realm="PressPlay admin"');
});

test("adminAuth: 401 on a wrong password", () => {
  for (const pass of ["wrong", "", SECRET.slice(0, -1), SECRET + "x"]) {
    const r = adminRefusal(SECRET, basic("admin", pass));
    assert.equal(r.status, 401, `password ${JSON.stringify(pass)}`);
    assert.match(r.headers["WWW-Authenticate"], /^Basic /);
  }
});

test("adminAuth: 401 on a malformed header", () => {
  for (const h of [SECRET, `Bearer ${SECRET}`, "Basic", "Basic !!!not-base64!!!",
    `Basic ${Buffer.from(SECRET).toString("base64")}`]) {
    assert.equal(adminRefusal(SECRET, h).status, 401, `header ${JSON.stringify(h)}`);
  }
});

test("adminAuth: the refusal never contains the secret", () => {
  const r = adminRefusal(SECRET, basic("admin", "wrong"));
  assert.ok(!JSON.stringify(r).includes(SECRET));
});

test("adminAuth: the right password with any user name is let through", () => {
  assert.equal(adminRefusal(SECRET, basic("admin", SECRET)), null);
  assert.equal(adminRefusal(SECRET, basic("", SECRET)), null);
  assert.equal(adminRefusal("pa:ss", basic("x", "pa:ss")), null);
});
