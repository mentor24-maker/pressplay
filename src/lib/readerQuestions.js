/**
 * PressPlay Today — questions readers send through the Ask the Newsroom block (PP-99).
 *
 * A reader types a question or story idea (and, if they like, a name and email)
 * into a form on a built page. This file holds:
 * - checkQuestion: the field rules, run again on the server;
 * - parseSubmission / sameSite / ipBrake: the request's shape, origin and the
 *   per-address brake (kept in the server's memory only, never saved);
 * - pageHasForm: the page address must be a published page carrying the block;
 * - saveQuestion: one step in the database (save_reader_question in
 *   supabase/schema.sql), so the day's limit holds in a burst;
 * - listQuestions / setQuestionStatus: the admin inbox's read and status change.
 *
 * What readers type is a stranger's text: it is only ever shown as plain text,
 * and it is never written to a log, so nothing here puts a value in an error.
 * No `@/` imports, so `node --test` can load it with a fake client.
 */
import { mountainDay, sameSite } from "./gameEvents.js";
import { getPublishedPage } from "./sitePages.js";

export { sameSite };
export const MAX_QUESTION = 1000;
export const MAX_NAME = 80;
export const MAX_EMAIL = 254;
export const MAX_BODY = 8000;
/** The form is open to anyone, so a flood stops here instead of filling the database. */
export const MAX_PER_DAY = 200;
export const MAX_PER_ADDRESS = 5;
export const ADDRESS_WINDOW_MS = 10 * 60 * 1000;
const PAGE = 1000;

export const STATUSES = Object.freeze(["new", "following_up", "closed"]);
export const STATUS_LABELS = Object.freeze({ new: "New", following_up: "Following Up", closed: "Closed" });

export const THANKS = "Thank you. Your question has gone to the newsroom.";
export const BUSY = "The newsroom has had a lot of questions today. Please try again later.";
export const NOT_SENT = "Your question was not sent because of a problem on our side. Please try again later.";
export const PREVIEW = "This is a preview copy of the site, so nothing you send here is saved.";

// Control characters the database refuses or a reader never meant (tab and new line stay in a question).
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** { ok: true, value: { question, name, email } } (name and email are null when left blank) or { ok: false, error } in plain words. */
export function checkQuestion(input) {
  const text = (v) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(CONTROL, "").trim() : "");
  const question = text(input?.question);
  const name = text(input?.name).replace(/\s+/g, " ");
  const email = text(input?.email);
  if (!question) return { ok: false, error: "Type your question or story idea first." };
  if (question.length > MAX_QUESTION) return { ok: false, error: `Your question may be at most ${MAX_QUESTION.toLocaleString("en-US")} characters.` };
  if (name.length > MAX_NAME) return { ok: false, error: `Your name may be at most ${MAX_NAME} characters.` };
  if (email && (email.length > MAX_EMAIL || !EMAIL.test(email))) return { ok: false, error: "That email address does not look right. Fix it, or leave it blank." };
  return { ok: true, value: { question, name: name || null, email: email || null } };
}

/** A request body as { question, name, email, website, page }, or null when it is not a JSON object of the right size. Fields of the wrong type become "". */
export function parseSubmission(text) {
  if (typeof text !== "string" || text.length > MAX_BODY) return null;
  let body;
  try { body = JSON.parse(text); } catch { return null; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const str = (v) => (typeof v === "string" ? v : "");
  return { question: str(body.question), name: str(body.name), email: str(body.email), website: str(body.website), page: str(body.page) };
}

/**
 * A brake on one internet address: at most `max` sends in `windowMs`. The count
 * lives in this server instance's memory only (a best-effort brake; the
 * day's limit in the database is exact), and no address is ever saved.
 * `take(address)` returns true and counts the send, or false when the address is over.
 */
export function ipBrake({ max = MAX_PER_ADDRESS, windowMs = ADDRESS_WINDOW_MS, keep = 5000 } = {}) {
  const seen = new Map();
  return {
    take(address, now = Date.now()) {
      const times = (seen.get(address) || []).filter((t) => t > now - windowMs);
      if (times.length >= max) { seen.set(address, times); return false; }
      if (seen.size > keep) seen.clear(); // clear before setting, so this address keeps its entry
      times.push(now);
      seen.set(address, times);
      return true;
    },
  };
}

/** The page address a form names ("/ask-test" or "ask-test") as a slug, or "" when it is not one. */
export function slugOf(page) {
  const s = typeof page === "string" ? page.trim().replace(/^\//, "") : "";
  return s;
}

/** True only for a published page whose blocks include an Ask the Newsroom block: { ok: true, slug } or { ok: false } (or { error } when the page could not be read). */
export async function pageHasForm(supabase, page) {
  const slug = slugOf(page);
  const res = await getPublishedPage(supabase, slug);
  if (res.error) return { error: res.error };
  const has = Array.isArray(res.page?.blocks) && res.page.blocks.some((b) => b?.type === "ask");
  return has ? { ok: true, slug } : { ok: false };
}

/**
 * Saves one question: { ok: true }, { ok: true, full: true } past the day's limit, or { ok: false, error }.
 * The error never holds what the reader typed (a database message can quote the row), only the database's own code.
 */
export async function saveQuestion(supabase, value, slug, now = new Date()) {
  const { data, error } = await supabase.rpc("save_reader_question", {
    p_question: value.question, p_name: value.name, p_email: value.email, p_page: `/${slug}`, p_day: mountainDay(now), p_max: MAX_PER_DAY,
  });
  if (error) return { ok: false, error: `the database refused it${error.code ? ` (${error.code})` : ""}` };
  if (data === "full") return { ok: true, full: true };
  return data === "saved" ? { ok: true } : { ok: false, error: "the database gave no clear answer" };
}

/** Every question, newest first, every page of 1,000: { rows } or { error } (the database's error, for the admin to read). */
export async function listQuestions(supabase) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("reader_questions").select("id,question,name,email,page,status,created_at").order("id", { ascending: false }).range(from, from + PAGE - 1);
    if (error || !data) return { error: error || { message: "no answer" } };
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return { rows };
}

/** Sets one question's status and reads it back: { ok: true, status } or { ok: false, error }. */
export async function setQuestionStatus(supabase, id, status) {
  const n = typeof id === "string" && /^\d+$/.test(id.trim()) ? Number(id) : id;
  if (!Number.isInteger(n) || n <= 0) return { ok: false, error: "No such question." };
  if (!STATUSES.includes(status)) return { ok: false, error: "That is not a status a question can have." };
  const up = await supabase.from("reader_questions").update({ status }).eq("id", n).select("id,status");
  if (up.error) return { ok: false, error: `could not change question ${n}: ${up.error.message}` };
  if (!up.data || up.data.length !== 1) return { ok: false, error: `question ${n} was not changed (it may no longer exist)` };
  if (up.data[0].status !== status) return { ok: false, error: `question ${n} was not saved as ${STATUS_LABELS[status]}` };
  return { ok: true, status };
}
