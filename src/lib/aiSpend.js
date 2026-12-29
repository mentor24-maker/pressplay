/**
 * The ONE place every call to Claude is booked, checked against the monthly
 * cap and settled. Nothing else in src/ may write to the private `ai_spend`
 * table (aiSpend.test.mjs fails if a file does), so the rule is written once.
 *
 * Every caller (fact sheets, the local quiz, poll, satire, headline,
 * neighborhood and predictions drafters, the daily news quiz and the lesson
 * update) does the same three steps, in this order:
 *
 * Every step names the newsroom whose $10 it counts toward (PP-135).
 *
 * 1. `bookSpend`: book the call at the most it could cost, BEFORE it is made.
 * 2. `spentThisMonth`: read the month's total back, with the booking in it.
 *    Booking first is on purpose: two runs at the same moment cannot both
 *    slip under the cap. Over `MONTHLY_CAP_USD`, the caller settles the
 *    booking as `over_cap` and makes no call.
 * 3. `settleSpend`: after the call, settle the booking at what it really
 *    cost. A call with no answer is settled without a cost, so the booking
 *    keeps counting at its worst case.
 *
 * What each caller does with a failure (a failed step, or only a log line)
 * stays in the caller.
 */

import { needNewsroom } from "./newsrooms.js";

/** The most the AI may cost in one calendar month, in dollars, FOR EACH NEWSROOM (PP-135): one paper never uses up another's. */
export const MONTHLY_CAP_USD = 10;

/** The month a booking counts against: "YYYY-MM", UTC. */
export const monthOf = (now) => new Date(now).toISOString().slice(0, 7);

/** Rows read per request (Supabase returns at most 1,000). */
const SPEND_PAGE_ROWS = 1000;

/** Dollars this newsroom has booked this month: a settled call's real cost, else its worst-case booking. The newsroom is required. */
export async function spentThisMonth(supabase, newsroomId, now = Date.now()) {
  needNewsroom(newsroomId);
  let total = 0;
  for (let from = 0; ; from += SPEND_PAGE_ROWS) {
    const { data, error } = await supabase.from("ai_spend").select("id,reserved_usd,cost_usd").eq("month", monthOf(now)).eq("newsroom_id", newsroomId).order("id", { ascending: true }).range(from, from + SPEND_PAGE_ROWS - 1);
    if (error) throw new Error(error.message);
    for (const r of data || []) total += Number(r.cost_usd ?? r.reserved_usd ?? 0);
    if (!data || data.length < SPEND_PAGE_ROWS) return total;
  }
}

/**
 * Book a call before it is made. `booking` is the whole row (month, purpose,
 * event_key, story_set, story_guids, model, reserved_usd, outcome "booked").
 * `newsroomId` is the newsroom whose budget pays; it is required and is written onto the row.
 * Returns `{ id }`, or `{ error }` when the booking did not come back.
 */
export async function bookSpend(supabase, newsroomId, booking) {
  needNewsroom(newsroomId);
  const ins = await supabase.from("ai_spend").insert([{ ...booking, newsroom_id: newsroomId }]).select("id");
  if (ins.error || !ins.data || ins.data.length !== 1) return { error: (ins.error && ins.error.message) || "the booking did not come back" };
  return { id: ins.data[0].id };
}

/**
 * Settle a booking: `patch` carries the real outcome and, usually, the cost.
 * Returns null when the change stuck, else a sentence saying why it did not.
 * Either way the worst-case booking still counts, so the cap holds.
 */
export async function settleSpend(supabase, id, patch) {
  const up = await supabase.from("ai_spend").update(patch).eq("id", id).select("id,outcome");
  if (up.error || !up.data || up.data.length !== 1 || up.data[0].outcome !== patch.outcome) {
    return `${(up.error && up.error.message) || "the change did not stick"}; its worst-case booking still counts`;
  }
  return null;
}
