/**
 * PressPlay Today — the Fact, Fiction, or Satire page's data (PP-41).
 *
 * The drafter (src/lib/localSatire.js) saves a round as a DRAFT in `games`
 * (type 'satire'). Publishing is the admin Games manager's one path
 * (src/lib/adminGames.js); this module only has:
 * - isRound / fullRound / publicRound: what counts as a playable round, all of it, and what of it the browser gets
 * - latestFactFictionSatire: the public page reads the newest published round
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { questionKey } from "./questionKey.js";

export const PAGE_PATH = "/fact-fiction-satire";
export const CHOICES = Object.freeze(["fact", "fiction", "satire"]);
const RECENT = 30;

/** True for a games row that is a local Fact, Fiction, or Satire round. */
export function isRound(game) {
  return !!game && game.type === "satire" && game.payload?.local === true
    && Array.isArray(game.payload?.headlines) && game.payload.headlines.length > 0;
}

/**
 * The order headlines are shown in. It depends only on what the player can already see (each headline's own text), never on the order
 * they were saved in: the drafter saves the real ones first, so a shuffle of the saved order could be undone from the page (PP-105).
 */
export function shownOrder(headlines) {
  return headlines
    .map((h) => ({ h, k: questionKey(h.headline, CHOICES) }))
    .sort((x, y) => (x.k < y.k ? -1 : x.k > y.k ? 1 : x.h.headline < y.h.headline ? -1 : x.h.headline > y.h.headline ? 1 : 0))
    .map(({ h }) => h);
}

/** A round with its answers, sources and links, for the server and the admin preview only (PP-105). Null when fewer than two valid headlines. */
export function fullRound(game) {
  if (!isRound(game)) return null;
  const headlines = game.payload.headlines
    .filter((h) => h && typeof h.headline === "string" && h.headline.trim() && CHOICES.includes(h.answer))
    .map((h) => ({
      headline: h.headline.trim(),
      answer: h.answer,
      source: h.answer === "fact" && typeof h.source === "string" ? h.source : "",
      url: h.answer === "fact" && typeof h.url === "string" && /^https?:\/\//i.test(h.url) ? h.url : "",
    }));
  if (headlines.length < 2) return null;
  return {
    id: game.id,
    title: typeof game.payload.title === "string" ? game.payload.title : "Fact, Fiction, or Satire",
    headlines: shownOrder(headlines),
    publishedAt: game.published_at || null,
  };
}

/** What the browser gets before a headline is answered: the headline alone. A real headline's source and link would give it away (PP-105). */
export function publicRound(game) {
  const full = fullRound(game);
  return full && { ...full, headlines: full.headlines.map(({ headline }) => ({ headline })) };
}

/** The newest published round as the page shows it, or null. */
export async function latestFactFictionSatire(supabase) {
  const { data, error } = await supabase.from("games")
    .select("id,type,status,payload,created_at,published_at")
    .eq("type", "satire")
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(RECENT);
  if (error) throw new Error(error.message);
  for (const row of data || []) {
    const round = publicRound(row);
    if (round) return round;
  }
  return null;
}
