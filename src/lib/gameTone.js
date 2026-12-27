/**
 * PressPlay Today — which stories are fit to be a game (PP-88).
 *
 * A game is something to enjoy, so no drafter works from a death, a violent
 * crime, a war or a tragedy. Two layers, because neither is enough alone:
 *
 * 1. `gameStories` drops stories whose headline or snippet plainly says so,
 *    BEFORE the AI is asked. The poll needs this one: it takes the top story,
 *    and the top story is often the grimmest.
 * 2. `TONE_RULE` goes in every drafter's instructions, for what words alone
 *    cannot catch.
 *
 * Wrongly dropping a story costs nothing (there are plenty), so the lists lean
 * that way. Sports stories get the short list only: "shooting", "attack" and
 * "injured" are everyday words there. Nothing here hides a story from the site.
 *
 * Plain functions, no `@/` imports, so `node --test` can load it.
 */

/** Grim in any story, sports included. */
const ALWAYS = new RegExp(`\\b(?:${[
  "kill(?:s|ed|ing|ings)?", "murder\\w*", "homicides?", "manslaughter", "massacre\\w*", "dead", "deadly", "die[sd]?", "dying", "deaths?", "fatal\\w*",
  "funerals?", "obituar\\w+", "suicid\\w+", "corpses?", "body (?:of|found)", "bodies", "griev\\w+", "grief", "mourn\\w*",
  "rap(?:e|ed|es|ist|ists)", "sexual(?:ly)? (?:assault|abuse|misconduct)\\w*", "molest\\w*", "traffick\\w+", "stabb\\w+", "gun(?:man|men|point|fire|shots?)",
  "kidnap\\w*", "abduct\\w*", "hostages?", "terroris\\w+", "genocide", "overdos\\w+", "missiles?", "air ?strikes?", "bombings?", "bombed", "casualt\\w+",
  "arrest(?:s|ed)?", "sentenced", "charged with", "domestic violence",
].join("|")})\\b`, "i");

/** Grim everywhere but in sports, where these are everyday words. */
const NOT_SPORTS = new RegExp(`\\b(?:${[
  "shootings?", "(?:was|were|been|fatally) shot", "shot (?:dead|and|in|at)", "assault\\w*", "attack(?:s|ed|er|ers)?", "robber\\w*", "burglar\\w*", "home invasion",
  "suspects?", "victims?", "injured", "wounded", "seriously hurt", "crush", "violence", "violent",
].join("|")})\\b`, "i");

/** True when the story's headline or snippet is plainly about a death, violent crime, war or tragedy. */
export function isGrim(story) {
  const words = `${story?.title || ""} ${story?.snippet || ""}`;
  return ALWAYS.test(words) || (story?.category !== "spt" && NOT_SPORTS.test(words));
}

/** The stories a game may be drafted from, in the order given, at most `limit`. */
export const gameStories = (stories, limit = Infinity) => (stories || []).filter((s) => !isGrim(s)).slice(0, limit);

/** How many times `limit` stories to read, so enough are left once grim ones are dropped. */
export const READ_AHEAD = 5;

/** In every drafter's instructions. */
export const TONE_RULE = `TONE: this is a game a newspaper offers its readers to enjoy. Never use a story, or a detail from a story, about a death, a killing, violent or sexual crime, an arrest, war or an attack, a serious accident or illness, or a disaster that hurt people or cost them their homes. Prefer civic life, culture, food, the outdoors, business, science and sports. This rule outranks every number asked for above: giving fewer than asked, or none, is right when too few stories are suitable.`;
