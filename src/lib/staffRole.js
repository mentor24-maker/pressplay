/**
 * PressPlay Today — who is staff, and what each role may do (PP-46).
 *
 * Signing in (PP-45) proves who someone is; this says what they may do.
 * - `admin`: everything.
 * - `editor`: the dashboard, Today's Five, Newsletter Draft, Stories, Sources, Missed Stories, Reader Clicks, Games (including Approve), Train the AI, Pages, Community Events and Reader Questions;
 *   not Users, Players or Subscribers.
 * - no role (a signed-in account with no `staff` row and not listed in
 *   STAFF_ADMIN_EMAILS): nothing.
 * The first admin comes from the STAFF_ADMIN_EMAILS setting, so the very
 * first person can get in before any `staff` row exists. An empty or missing
 * setting makes nobody an admin by email.
 *
 * Plain functions, no `@/` imports, so `node --test` can load it.
 */
export const ROLES = ["admin", "editor"];

/** The admin pages a role may open, by the key each page passes to its gate. */
const PAGES = {
  admin: ["dashboard", "today", "newsletter", "stories", "sources", "coverage", "clicks", "games", "train", "pages", "events", "questions", "users", "players", "subscribers"],
  editor: ["dashboard", "today", "newsletter", "stories", "sources", "coverage", "clicks", "games", "train", "pages", "events", "questions"],
};

export const NO_ROLE_MESSAGE = "Your account has no staff role.";
export const ADMINS_ONLY_MESSAGE = "Admins only.";

/** "A@x.com, b@y.com" -> ["a@x.com", "b@y.com"]: lower case, no spaces, no blanks. */
export function parseAdminEmails(setting) {
  if (typeof setting !== "string") return [];
  return setting.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

/** The role of a signed-in user: their staff row's role, else admin when their email is listed (never for a self-registered player account), else null. */
export function roleFor({ user, row, adminEmails }) {
  if (!user || !user.id) return null;
  if (row && ROLES.includes(row.role)) return row.role;
  // A self-registered player account never becomes admin through the email list (PP-60); an admin's invite gives it a staff row instead.
  if (user.app_metadata?.player === true) return null;
  const email = typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
  const listed = Array.isArray(adminEmails) ? adminEmails : parseAdminEmails(adminEmails);
  if (email && listed.includes(email)) return "admin";
  return null;
}

/** May this role open this admin page? */
export function canSee(role, page) {
  return !!PAGES[role] && PAGES[role].includes(page);
}

/** May this role approve a game? */
export function canApprove(role) {
  return role === "admin" || role === "editor";
}

/** The menu links a role sees, from [label, href, page] triples. */
export function menuFor(role, links) {
  return links.filter(([, , page]) => canSee(role, page));
}

/** The plain message for a role turned away from a page, or null when it may see it. */
export function pageRefusal(role, page) {
  if (!role) return NO_ROLE_MESSAGE;
  if (!canSee(role, page)) return ADMINS_ONLY_MESSAGE;
  return null;
}
