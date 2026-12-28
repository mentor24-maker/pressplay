import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAdminEmails, roleFor, canSee, canApprove, menuFor, pageRefusal, NO_ROLE_MESSAGE, ADMINS_ONLY_MESSAGE } from "./staffRole.js";

const user = (email = "a@x.com") => ({ id: "u1", email });

test("a staff row's role wins", () => {
  assert.equal(roleFor({ user: user(), row: { role: "editor" }, adminEmails: [] }), "editor");
  assert.equal(roleFor({ user: user("a@x.com"), row: { role: "editor" }, adminEmails: ["a@x.com"] }), "editor");
  assert.equal(roleFor({ user: user(), row: { role: "admin" }, adminEmails: [] }), "admin");
});

test("a listed email is admin with no row, ignoring capitals and spaces", () => {
  const adminEmails = parseAdminEmails(" Dane@Example.com , other@x.com ,, ");
  assert.deepEqual(adminEmails, ["dane@example.com", "other@x.com"]);
  assert.equal(roleFor({ user: user("DANE@example.COM "), row: null, adminEmails }), "admin");
  assert.equal(roleFor({ user: user("dane@example.com"), row: null, adminEmails: " Dane@Example.com " }), "admin");
});

test("an unlisted email with no row has no role", () => {
  assert.equal(roleFor({ user: user("nobody@x.com"), row: null, adminEmails: ["a@x.com"] }), null);
  assert.equal(roleFor({ user: user(), row: { role: "owner" }, adminEmails: [] }), null);
  assert.equal(roleFor({ user: null, row: { role: "admin" }, adminEmails: ["a@x.com"] }), null);
});

test("an empty or missing setting makes nobody admin by email", () => {
  for (const setting of ["", "  ", ",", undefined, null]) {
    assert.deepEqual(parseAdminEmails(setting), []);
    assert.equal(roleFor({ user: user(""), row: null, adminEmails: setting }), null);
    assert.equal(roleFor({ user: { id: "u1" }, row: null, adminEmails: setting }), null);
  }
});

test("editors may approve and see Pages but not Users; admins see everything", () => {
  for (const page of ["dashboard", "today", "newsletter", "stories", "sources", "coverage", "clicks", "games", "pages", "events", "questions"]) assert.equal(canSee("editor", page), true, page);
  assert.equal(canSee("editor", "users"), false);
  for (const page of ["dashboard", "today", "newsletter", "stories", "sources", "coverage", "clicks", "games", "pages", "events", "questions", "users", "players"]) assert.equal(canSee("admin", page), true, page);
  assert.equal(canSee("editor", "subscribers"), false, "an editor never sees Subscribers");
  assert.equal(canSee("admin", "subscribers"), true);
  assert.equal(canApprove("editor"), true);
  assert.equal(canApprove("admin"), true);
});

test("no role may do nothing", () => {
  for (const page of ["dashboard", "today", "newsletter", "stories", "sources", "coverage", "clicks", "games", "pages", "events", "questions", "users", "subscribers"]) assert.equal(canSee(null, page), false, page);
  assert.equal(canApprove(null), false);
  assert.equal(canApprove(undefined), false);
  assert.equal(canSee("owner", "dashboard"), false);
});

test("the menu hides Users from editors and everything from no role", () => {
  const links = [["Dashboard", "/admin", "dashboard"], ["Pages", "/admin/pages", "pages"], ["Users", "/admin/users", "users"]];
  assert.deepEqual(menuFor("editor", links).map((l) => l[0]), ["Dashboard", "Pages"]);
  assert.equal(menuFor("admin", links).length, 3);
  assert.equal(menuFor(null, links).length, 0);
});

test("pageRefusal gives the plain message", () => {
  assert.equal(pageRefusal(null, "games"), NO_ROLE_MESSAGE);
  assert.equal(pageRefusal("editor", "users"), ADMINS_ONLY_MESSAGE);
  assert.equal(pageRefusal("editor", "games"), null);
  assert.equal(pageRefusal("admin", "users"), null);
});
