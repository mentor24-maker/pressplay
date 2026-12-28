/**
 * PressPlay Today — the newsletter list readers join through a Newsletter Signup block (PP-101).
 *
 * A reader types an email address into a form on a built page. PressPlay sends
 * no email: it only keeps the list. This file holds:
 * - checkSignup: the address rules, run again on the server;
 * - parseSubmission / sameSite / ipBrake: the request's shape, origin and the
 *   per-address brake (kept in the server's memory only, never saved);
 * - pageHasSignup: the page must be published, carry a Newsletter Signup block,
 *   and that block's consent sentence must be the one the reader was shown;
 * - saveSubscriber: one step in the database (save_newsletter_subscriber in
 *   supabase/schema.sql), so the day's limit holds in a burst and an address is
 *   kept once;
 * - listSubscribers / removeSubscriber: the admin page's read and removal;
 * - toCsv: the download's text, safe to open in a spreadsheet.
 *
 * An email address is personal: it is only ever shown as plain text and it is
 * never written to a log, so nothing here puts a value in an error.
 * No `@/` imports, so `node --test` can load it with a fake client.
 */
import { mountainDay, sameSite } from "./gameEvents.js";
import { ipBrake } from "./readerQuestions.js";
import { getPublishedPage } from "./sitePages.js";
import { STORY_TIME_ZONE } from "./storyTime.js";

export { sameSite, ipBrake };
export const MAX_EMAIL = 254;
export const MAX_CONSENT = 300;
export const MAX_BODY = 4000;
/** The form is open to anyone, so a flood stops here instead of filling the database. */
export const MAX_PER_DAY = 500;
const PAGE = 1000;

export const THANKS = "Thank you for signing up.";
export const BUSY = "Too many people have signed up today, or you have tried too many times. Please try again later.";
export const NOT_SENT = "Your signup was not saved because of a problem on our side. Please try again later.";
export const STALE = "This page has changed since you opened it. Please reload the page and sign up again.";
export const PREVIEW = "This is a preview copy of the site, so nothing you send here is saved.";

// Control characters the database refuses or a reader never meant.
const CONTROL = /[\u0000-\u001F\u007F]/g;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A consent sentence as compared and saved: one line, single spaces, no ends. */
export const tidyConsent = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/** { ok: true, value: { email } } (lower case) or { ok: false, error } in plain words. */
export function checkSignup(input) {
  const raw = typeof input?.email === "string" ? input.email.replace(CONTROL, "").trim() : "";
  if (!raw) return { ok: false, error: "Type your email address first." };
  if (raw.length > MAX_EMAIL || !EMAIL.test(raw)) return { ok: false, error: "That email address does not look right. Please check it and try again." };
  return { ok: true, value: { email: raw.toLowerCase() } };
}

/** A request body as { email, consent, website, page }, or null when it is not a JSON object of the right size. Fields of the wrong type become "". */
export function parseSubmission(text) {
  if (typeof text !== "string" || text.length > MAX_BODY) return null;
  let body;
  try { body = JSON.parse(text); } catch { return null; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const str = (v) => (typeof v === "string" ? v : "");
  return { email: str(body.email), consent: str(body.consent), website: str(body.website), page: str(body.page) };
}

/** The page address a form names ("/signup-test" or "signup-test") as a slug, or "" when it is not one. */
export function slugOf(page) {
  return typeof page === "string" ? page.trim().replace(/^\//, "") : "";
}

/**
 * True only for a published page carrying a Newsletter Signup block whose
 * consent sentence is the one the reader was shown:
 * { ok: true, slug, consent }, { ok: false } (no such page or block), { ok: false, stale: true }
 * (the page has the block but its sentence changed), or { error } when the page could not be read.
 */
export async function pageHasSignup(supabase, page, consent) {
  const slug = slugOf(page);
  const res = await getPublishedPage(supabase, slug);
  if (res.error) return { error: res.error };
  const blocks = Array.isArray(res.page?.blocks) ? res.page.blocks.filter((b) => b?.type === "newsletter") : [];
  if (!blocks.length) return { ok: false };
  const shown = tidyConsent(consent);
  const match = shown && blocks.find((b) => tidyConsent(b.consent) === shown);
  return match ? { ok: true, slug, consent: shown } : { ok: false, stale: true };
}

/**
 * Saves one address: { ok: true } (an address already on the list counts as saved and is left unchanged),
 * { ok: true, full: true } past the day's limit of new addresses, or { ok: false, error }.
 * The error never holds the address (a database message can quote the row), only the database's own code.
 */
export async function saveSubscriber(supabase, value, slug, consent, now = new Date()) {
  const { data, error } = await supabase.rpc("save_newsletter_subscriber", {
    p_email: value.email, p_page: `/${slug}`, p_consent: consent, p_day: mountainDay(now), p_max: MAX_PER_DAY,
  });
  if (error) return { ok: false, error: `the database refused it${error.code ? ` (${error.code})` : ""}` };
  if (data === "full") return { ok: true, full: true };
  return data === "saved" ? { ok: true } : { ok: false, error: "the database gave no clear answer" };
}

/** Every subscriber, newest first, every page of 1,000: { rows } or { error } (the database's error). A failure part-way is an error, never a short list. */
export async function listSubscribers(supabase) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("newsletter_subscribers").select("id,email,page,consent,created_at").order("id", { ascending: false }).range(from, from + PAGE - 1);
    if (error || !data) return { error: error || { message: "no answer" } };
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return { rows };
}

/** Removes one subscriber for good and reads the table back: { ok: true } or { ok: false, error } (the error never holds the address). */
export async function removeSubscriber(supabase, id) {
  const n = typeof id === "string" && /^\d+$/.test(id.trim()) ? Number(id) : id;
  if (!Number.isInteger(n) || n <= 0) return { ok: false, error: "No such subscriber." };
  const del = await supabase.from("newsletter_subscribers").delete().eq("id", n).select("id");
  if (del.error) return { ok: false, error: `the subscriber was not removed: ${del.error.message}` };
  if (!del.data || del.data.length !== 1) return { ok: false, error: "the subscriber was not removed (they may already be gone)" };
  const back = await supabase.from("newsletter_subscribers").select("id").eq("id", n);
  if (back.error) return { ok: false, error: `the subscriber was removed, but the check afterwards failed: ${back.error.message}` };
  if (!back.data || back.data.length) return { ok: false, error: "the subscriber is still on the list" };
  return { ok: true };
}

/** One CSV cell: quoted when it holds a comma, quote or line break, and an apostrophe first when it starts with = + - @ (or a tab or return), so a spreadsheet never runs a stranger's text as a formula. */
export function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const TIME = new Intl.DateTimeFormat("en-CA", { timeZone: STORY_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** "2026-12-27 13:05" in Mountain time, or "" when the time is missing. */
export function csvTime(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "";
  const p = Object.fromEntries(TIME.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

export const CSV_HEADER = ["Email", "Signed Up (Mountain Time)", "Page", "Consent Wording"];

/** The download's text: a header row and one row per subscriber, lines ending CRLF, with a byte-order mark so Excel reads it as UTF-8. */
export function toCsv(rows) {
  const lines = [CSV_HEADER, ...rows.map((r) => [r.email, csvTime(r.created_at), r.page, r.consent])];
  return `\uFEFF${lines.map((cells) => cells.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
