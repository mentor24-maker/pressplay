import { test } from "node:test";
import assert from "node:assert/strict";
import { adminRefusal, safeNext } from "./adminAuth.js";

// Made-up values: no real key belongs in a test.
const URL = "https://example.supabase.co";
const KEY = "made-up-anon-key";
const USER = { id: "u1", email: "staff@example.com" };

test("adminAuth: Supabase settings missing means not-connected, even with a user", () => {
  assert.deepEqual(adminRefusal({ url: "", anonKey: KEY, user: USER }), { kind: "not-connected" });
  assert.deepEqual(adminRefusal({ url: URL, anonKey: undefined, user: USER }), { kind: "not-connected" });
});

test("adminAuth: no signed-in user means sign-in", () => {
  for (const user of [null, undefined, {}]) {
    assert.deepEqual(adminRefusal({ url: URL, anonKey: KEY, user }), { kind: "sign-in" });
  }
});

test("adminAuth: a signed-in user is let through", () => {
  assert.equal(adminRefusal({ url: URL, anonKey: KEY, user: USER }), null);
});

test("adminAuth: safeNext keeps admin addresses and nothing else", () => {
  assert.equal(safeNext("/admin/games"), "/admin/games");
  assert.equal(safeNext("/admin"), "/admin");
  for (const bad of [undefined, null, "", "https://evil.example", "//evil.example", "/other", "/admin/../x", "/admin/login", "/adminx", "/admin?x=1"]) {
    assert.equal(safeNext(bad), "/admin", String(bad));
  }
});

test("adminAuth: only the login and register pages open without a session", async () => {
  const { isOpenAdminPath, REGISTER_PATH } = await import("./adminAuth.js");
  assert.equal(REGISTER_PATH, "/admin/register");
  for (const ok of ["/admin/login", "/admin/login/", "/admin/register", "/admin/register/"]) {
    assert.equal(isOpenAdminPath(ok), true, ok);
  }
  for (const no of ["/admin", "/admin/users", "/admin/registers", "/admin/register/x", "/admin/users/register", "/admin/login/x", undefined, null, ""]) {
    assert.equal(isOpenAdminPath(no), false, String(no));
  }
});

test("adminAuth: safeNext never sends someone back to the register page", async () => {
  assert.equal(safeNext("/admin/register"), "/admin");
  assert.equal(safeNext("/admin/register/x"), "/admin");
});
