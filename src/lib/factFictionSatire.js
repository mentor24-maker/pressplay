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
export const PAGE_PATH = "/fact-fiction-satire";
export const CHOICES = Object.freeze(["fact", "fiction", "satire"]);
const RECENT = 30;

/** True for a games row that is a local Fact, Fiction, or Satire round. */
export function isRound(game) {
  return !!game && game.type === "satire" && game.payload?.local === true
    && Array.isArray(game.payload?.headlines) && game.payload.headlines.length > 0;
}

/** A small deterministic shuffle (seeded by the game id), so the answers are not always in the same order and the server and browser agree. */
export function shuffled(list, seed) {
  const out = [...list];
  let s = (Number(seed) || 1) >>> 0 || 1;
  for (let i = out.length - 1; i > 0; i--) {
    // mulberry32 step: mixes all the bits, so neighbouring game ids give unrelated orders
    s = (s + 0x6d2b79f5) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    const r = ((z ^ (z >>> 14)) >>> 0) / 2 ** 32;
    const j = Math.floor(r * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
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
    headlines: shuffled(headlines, game.id),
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
