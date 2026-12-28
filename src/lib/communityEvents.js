/**
 * PressPlay Today — the community events calendar (PP-100).
 *
 * Anyone may send in a local event from /events; staff approve or decline it in
 * /admin/events; only approved events from today on show on /events. This file holds:
 * - mountainToInstant: the form's wall-clock date and time, read as Mountain time
 *   (America/Denver) on the server, never with the server's own UTC clock;
 * - checkEvent: the field rules, run again on the server;
 * - saveEvent: one step in the database (save_community_event in
 *   supabase/schema.sql), so the day's limit holds in a burst;
 * - listUpcoming / groupByDay: the public list, worked out fresh on every visit;
 * - listAll / setEventStatus: the admin's read and Approve / Decline.
 *
 * What people type is a stranger's text: it is only ever shown as plain text,
 * and it is never written to a log, so nothing here puts a value in an error.
 * No `@/` imports, so `node --test` can load it with a fake client.
 */
import { mountainDay } from "./gameEvents.js";
import { STORY_TIME_ZONE } from "./storyTime.js";

export const MAX_TITLE = 120;
export const MAX_PLACE = 200;
export const MAX_DESCRIPTION = 500;
export const MAX_LINK = 500;
/** The form is open to anyone, so a flood stops here instead of filling the database. */
export const MAX_PER_DAY = 100;
export const MAX_PER_ADDRESS = 5;
export const ADDRESS_WINDOW_MS = 10 * 60 * 1000;
export const MAX_BODY = 8000;
const PAGE = 1000;
const YEAR_MS = 366 * 24 * 3600 * 1000;

export const STATUSES = Object.freeze(["waiting", "approved", "declined"]);
export const STATUS_LABELS = Object.freeze({ waiting: "Waiting", approved: "Approved", declined: "Declined" });

export const THANKS = "Thank you. Staff will look at your event before it appears on the calendar.";
export const BUSY = "We have had a lot of events sent in today. Please try again later.";
export const NOT_SENT = "Your event was not sent because of a problem on our side. Please try again later.";
export const PREVIEW = "This is a preview copy of the site, so nothing you send here is saved.";

// Control characters the database refuses or a person never meant.
const CONTROL = /[\u0000-\u001F\u007F]/g;

const WALL = new Intl.DateTimeFormat("en-CA", {
  timeZone: STORY_TIME_ZONE, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});

/** The Mountain-time wall clock of an instant, as "YYYY-MM-DDTHH:MM". */
export function wallClock(ms) {
  const p = Object.fromEntries(WALL.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/**
 * Reads "YYYY-MM-DDTHH:MM" (a date box's value) as Mountain time.
 * { ok: true, instant: Date }, or { ok: false, error } when it is not a real date and time,
 * or is a time that does not exist (the hour skipped on the spring clock-change day).
 * A time that happens twice (the hour repeated in autumn) means the first one.
 */
export function mountainToInstant(local) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(typeof local === "string" ? local.trim() : "");
  if (!m) return { ok: false, error: "Give the date and time of the event." };
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  const wanted = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
  // Mountain time is either 6 hours (summer) or 7 hours (winter) behind UTC; keep the one whose wall clock matches.
  const fits = [6, 7].map((hours) => asUtc + hours * 3600000).filter((t) => wallClock(t) === wanted);
  if (!fits.length) {
    return { ok: false, error: "That date and time is not a real one in Mountain time. Please check it." };
  }
  return { ok: true, instant: new Date(Math.min(...fits)) };
}

const text = (v) => (typeof v === "string" ? v.replace(CONTROL, " ").replace(/\s+/g, " ").trim() : "");

// The description alone keeps its line breaks (at most one blank line in a row), the way reader questions do.
const longText = (v) => (typeof v === "string"
  ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ").split("\n").map((l) => l.replace(/[ \t\u00A0]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim()
  : "");

/** { ok: true, value } or { ok: false, error } for a link: http or https only, or left blank (value null). */
export function checkLink(raw) {
  const link = text(raw);
  if (!link) return { ok: true, value: null };
  if (link.length > MAX_LINK) return { ok: false, error: `The link may be at most ${MAX_LINK} characters.` };
  if (!/^https?:\/\/[^/]/i.test(link) || /[\s\\]/.test(link)) return { ok: false, error: "The link must start with https:// or http://, or be left blank." };
  let url;
  try { url = new URL(link); } catch { return { ok: false, error: "The link does not look right. Start it with https:// or http://, or leave it blank." }; }
  if (!url.hostname) return { ok: false, error: "The link does not look right. Start it with https:// or http://, or leave it blank." };
  if (url.username || url.password) return { ok: false, error: "The link may not hold a user name or password. Use the plain address." };
  return { ok: true, value: link };
}

/** Safe to put in an anchor: the stored link when it is an http or https address, else null. */
export function safeLink(link) {
  return checkLink(link).value || null;
}

/**
 * Checks what the form sent: { title, when, place, description, link }.
 * { ok: true, value: { title, startsAt (ISO), place, description, link } } or { ok: false, error } in plain words.
 */
export function checkEvent(input, now = new Date()) {
  const title = text(input?.title);
  const place = text(input?.place);
  const description = longText(input?.description);
  if (!title) return { ok: false, error: "Give the event a title." };
  if (title.length > MAX_TITLE) return { ok: false, error: `The title may be at most ${MAX_TITLE} characters.` };
  const when = text(input?.when);
  if (!when) return { ok: false, error: "Give the date and time of the event." };
  const at = mountainToInstant(when);
  if (!at.ok) return at;
  if (at.instant.getTime() < now.getTime()) return { ok: false, error: "That date and time has already passed. Give a date from now on." };
  if (at.instant.getTime() > now.getTime() + YEAR_MS) return { ok: false, error: "That date is more than a year away. Please check the year." };
  if (!place) return { ok: false, error: "Say where the event is." };
  if (place.length > MAX_PLACE) return { ok: false, error: `The place may be at most ${MAX_PLACE} characters.` };
  if (!description) return { ok: false, error: "Give a short description of the event." };
  if (description.length > MAX_DESCRIPTION) return { ok: false, error: `The description may be at most ${MAX_DESCRIPTION} characters.` };
  const link = checkLink(input?.link);
  if (!link.ok) return link;
  return { ok: true, value: { title, startsAt: at.instant.toISOString(), place, description, link: link.value } };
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

/**
 * Saves one event as Waiting: { ok: true }, { ok: true, full: true } past the day's limit, or { ok: false, error }.
 * The error never holds what was typed (a database message can quote the row), only the database's own code.
 */
export async function saveEvent(supabase, value, now = new Date()) {
  const { data, error } = await supabase.rpc("save_community_event", {
    p_title: value.title, p_starts_at: value.startsAt, p_place: value.place, p_description: value.description, p_link: value.link,
    p_day: mountainDay(now), p_max: MAX_PER_DAY,
  });
  if (error) return { ok: false, error: `the database refused it${error.code ? ` (${error.code})` : ""}` };
  if (data === "full") return { ok: true, full: true };
  return data === "saved" ? { ok: true } : { ok: false, error: "the database gave no clear answer" };
}

/**
 * Approved events from the start of today (Mountain time) on, soonest first, every page of 1,000:
 * { rows } or { error } (the database's error: a failed read is never an empty list).
 */
export async function listUpcoming(supabase, now = new Date()) {
  // Worked out from the calendar day: mountainMidnight is an hour off on the two clock-change days.
  const since = mountainToInstant(`${mountainDay(now)}T00:00`).instant.toISOString();
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("community_events").select("id,title,starts_at,place,description,link")
      .eq("status", "approved").gte("starts_at", since).order("starts_at", { ascending: true }).order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (error || !data) return { error: error || { message: "no answer" } };
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return { rows };
}

/** Rows with a `starts_at`, in order, as [{ day: "2026-12-30", events: [...] }]: one group per Mountain-time day. */
export function groupByDay(rows) {
  const groups = [];
  for (const row of rows) {
    const day = mountainDay(new Date(row.starts_at));
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.events.push(row);
    else groups.push({ day, events: [row] });
  }
  return groups;
}

const DAY_HEADING = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
const TIME_OF_DAY = new Intl.DateTimeFormat("en-US", { timeZone: STORY_TIME_ZONE, hour: "numeric", minute: "2-digit" });

/** "Wednesday, December 30, 2026" from a Mountain-time day, "2026-12-30". */
export function dayHeading(day) {
  return DAY_HEADING.format(new Date(`${day}T12:00:00Z`));
}

/** "7:30 PM" in Mountain time. */
export function timeOfDay(startsAt) {
  return TIME_OF_DAY.format(new Date(startsAt)).replace(/[\u202F\u00A0]/g, " ");
}

/** Every event, Waiting first then soonest, every page of 1,000: { rows } or { error }. */
export async function listAll(supabase) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("community_events").select("id,title,starts_at,place,description,link,status,created_at").order("id", { ascending: false }).range(from, from + PAGE - 1);
    if (error || !data) return { error: error || { message: "no answer" } };
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  const rank = (s) => (s === "waiting" ? 0 : 1);
  rows.sort((a, b) => rank(a.status) - rank(b.status) || Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id - b.id);
  return { rows };
}

/** Sets one event's status and reads it back: { ok: true, status } or { ok: false, error }. */
export async function setEventStatus(supabase, id, status) {
  const n = typeof id === "string" && /^\d+$/.test(id.trim()) ? Number(id) : id;
  if (!Number.isInteger(n) || n <= 0) return { ok: false, error: "No such event." };
  if (status !== "approved" && status !== "declined") return { ok: false, error: "An event can only be approved or declined." };
  const up = await supabase.from("community_events").update({ status }).eq("id", n).select("id,status");
  if (up.error) return { ok: false, error: `could not change event ${n}: ${up.error.message}` };
  if (!up.data || up.data.length !== 1) return { ok: false, error: `event ${n} was not changed (it may no longer exist)` };
  if (up.data[0].status !== status) return { ok: false, error: `event ${n} was not saved as ${STATUS_LABELS[status]}` };
  return { ok: true, status };
}
