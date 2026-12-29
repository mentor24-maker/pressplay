/**
 * PressPlay Today — the leaderboard (PP-131).
 *
 * The counting is done by one database function, `leaderboard_standings` (supabase/schema.sql), so it stays right above
 * 1,000 awards and only the server's key may call it. This file turns a page's address into a period and a game, asks
 * the function, and hands the page NAMES AND SCORES ONLY: the function returns each player's id so the server can find
 * the signed-in player's own row, and the id is dropped here, before anything reaches a page.
 *
 * Plain functions, no `@/` imports, so `node --test` can load it.
 */
import { todayMountain } from "./whatHappensNext.js";
import { GAME_KINDS } from "./playerProgress.js";
import { isPlayerAccount } from "./adminPlayers.js";

export const TOP = 50; // places shown on the page
export const TOP_ON_DASHBOARD = 5;

/** The three boards, first one is the default. */
export const PERIODS = Object.freeze([
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "all", label: "All time" },
]);

/** One board for every game, or one game's. */
export const GAME_FILTERS = Object.freeze([{ kind: "", label: "All games" }, ...GAME_KINDS.map((g) => ({ kind: g.kind, label: g.label }))]);

const DAY_MS = 86400000;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** The period from a page address's value: a known key, else the default ("This week"). */
export function parsePeriod(value) {
  const v = Array.isArray(value) ? value[0] : value;
  return PERIODS.some((p) => p.key === v) ? v : PERIODS[0].key;
}

/** The game filter from a page address's value: a known game kind, else "" (all games). */
export function parseGame(value) {
  const v = Array.isArray(value) ? value[0] : value;
  return GAME_KINDS.some((g) => g.kind === v) ? v : "";
}

/**
 * The first and last day (Mountain-time dates, "YYYY-MM-DD") a period covers, as the award's own `day` counts them.
 * The week runs Monday to Sunday and the month is the calendar month; both change over at midnight Mountain time,
 * summer and winter alike, because they are read from the Mountain-time date, never from a UTC clock.
 * "All time" has no limits (null). The end of a period is not capped at today: later days hold no awards.
 */
export function periodRange(period, now = Date.now()) {
  const today = todayMountain(now);
  if (period === "week") {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
    const from = addDays(today, -((weekday + 6) % 7));
    return { from, to: addDays(from, 6) };
  }
  if (period === "month") {
    const from = `${today.slice(0, 8)}01`;
    const next = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1)).toISOString().slice(0, 10);
    return { from, to: addDays(next, -1) };
  }
  return { from: null, to: null };
}

/** "5,000 points" */
export const pointsWord = (n) => `${n.toLocaleString("en-US")} ${Math.abs(n) === 1 ? "point" : "points"}`;

/**
 * Asks the database for a board. `playerId` is the signed-in player, so their own row comes back even when they are
 * below `limit` or have left the board. Returns
 *   { rows: [{ place, name, points, me }], mine: { place, name, points } | null, hidden: { points } | null }
 * or { error }. `mine` is the player's own row when they are lower than the rows shown; `hidden` is set when they left
 * the board (their total is still theirs to see). `hidden: true` (from loadViewer) sets `hidden` even when the player has
 * no points in the period, because the database returns no row for them then. No ids and no emails leave this function.
 */
export async function loadStandings(admin, { period = "week", kind = "", playerId, adminEmails = [], hidden: leftBoard = false, limit = TOP, now = Date.now() }) {
  const { from, to } = periodRange(period, now);
  const { data, error } = await admin.rpc("leaderboard_standings", {
    p_from: from, p_to: to, p_kind: kind || null, p_limit: limit, p_player: playerId, p_admin_emails: adminEmails,
  });
  if (error) return { error: error.message || "the leaderboard could not be read" };
  // An empty-bodied reply (a 404, say) comes back as no data and no error: that is a failed read, not an empty board.
  if (!Array.isArray(data)) return { error: "the leaderboard could not be read" };
  const rows = [];
  let mine = null;
  let hidden = null;
  for (const r of data) {
    const points = Number(r.points);
    if (!Number.isFinite(points)) return { error: "the leaderboard could not be read" };
    if (r.listed === false) { if (r.player_id === playerId) hidden = { points }; continue; }
    const place = Number(r.place);
    if (!Number.isInteger(place)) return { error: "the leaderboard could not be read" };
    const row = { place, name: String(r.display_name ?? ""), points, me: r.player_id === playerId };
    if (place <= limit) rows.push(row);
    else if (row.me) mine = { place, name: row.name, points };
  }
  if (leftBoard && !hidden) hidden = { points: 0 };
  rows.sort((a, b) => a.place - b.place);
  return { rows, mine, hidden };
}

/**
 * Who is looking: a registered player (and whether they left the board), or someone who gets the invitation.
 * A player has a profile and no staff role: a staff row (an invited editor or admin keeps their profile) or a listed
 * admin address on a non-player account both count as staff (the same rule as the admin Players page), and staff get the
 * invitation with nothing read for them. Returns { player: false } | { player: true, hidden } | { error }.
 * `user` is the signed-in Auth account.
 */
export async function loadViewer(admin, { user, adminEmails = [] }) {
  const [profile, staff] = await Promise.all([
    admin.from("profiles").select("id, leaderboard_hidden").eq("id", user.id).maybeSingle(),
    admin.from("staff").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  if (profile.error) return { error: profile.error.message || "the profile could not be read" };
  if (staff.error) return { error: staff.error.message || "the staff role could not be read" };
  const staffIds = new Set(staff.data ? [user.id] : []);
  if (!isPlayerAccount({ account: user, hasProfile: !!profile.data, staffIds, adminEmails })) return { player: false };
  return { player: true, hidden: profile.data.leaderboard_hidden === true };
}
