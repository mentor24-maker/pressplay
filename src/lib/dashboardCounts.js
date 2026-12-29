/**
 * The admin dashboard's three game counts (PP-136): Drafts Waiting, Results
 * Due and Games Published Today, for ONE newsroom.
 *
 * The server reads with the master key, so the database will not catch a
 * missed newsroom check: each query names the newsroom itself, and the
 * newsroom is a required argument (`needNewsroom`), never a quiet newsroom 1.
 * Each count reads on its own, so one that cannot be read does not blank the
 * others: it comes back as `{ error }`.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { needNewsroom } from "./newsrooms.js";
import { mountainMidnight } from "./mountainMidnight.js";
import { isResultDue, todayMountain } from "./whatHappensNext.js";

/** Run a read that returns { count } or { data }; never throws. */
async function safely(read) {
  try {
    const res = await read();
    return res.error ? { error: res.error.message } : res;
  } catch (err) {
    return { error: err.message };
  }
}

/**
 * { drafts, due, today }, each `{ count }` or `{ error }`.
 * Throws only when the newsroom is left out.
 */
export async function readGameCounts(supabase, newsroomId, { now = Date.now() } = {}) {
  needNewsroom(newsroomId);
  const [drafts, due, today] = await Promise.all([
    // Every draft game, as the Games page lists under Status: Draft.
    safely(() => supabase.from("games").select("id", { count: "exact", head: true }).eq("status", "draft").eq("newsroom_id", newsroomId)),
    // Published predictions whose decision day has come and that have no result yet.
    safely(async () => {
      const res = await supabase.from("games").select("id,type,payload").eq("type", "predict").eq("status", "published").eq("newsroom_id", newsroomId);
      if (res.error) return res;
      const day = todayMountain(now);
      return { count: (res.data || []).filter((g) => isResultDue(g, day)).length };
    }),
    safely(() => supabase.from("games").select("id", { count: "exact", head: true })
      .eq("status", "published").eq("newsroom_id", newsroomId).gte("published_at", mountainMidnight(new Date(now)))),
  ]);
  return { drafts, due, today };
}
