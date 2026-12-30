/**
 * PressPlay Today — the page builder's rules and reading/writing (PP-49).
 *
 * Staff build a simple page out of blocks in /admin/pages and publish it at
 * /<slug>. This file holds:
 * - checkSlug: lower-case letters, digits and single dashes, never one of the
 *   site's own addresses, so a page can never hide a real page;
 * - checkBlock / checkBlocks: heading, text and button link (no HTML is ever
 *   stored or rendered; a button goes to a path on this site or an https address);
 * - moveBlock / removeBlock: plain list changes the editor uses;
 * - listPages, getPage, getPublishedPage, createPage, savePage, publishPage,
 *   unpublishPage: each returns { ok, error } (or { rows } / { page }) and reads
 *   every write back.
 *
 * PP-51 adds two blocks that show live content: a game card (one published
 * game, by id) and latest headlines (1 to 10 newest stories, optionally one
 * category). checkGamesPublished refuses a game card for a game that is not
 * published; resolveBlocks fills the live content in at render time.
 *
 * No `@/` imports, so `node --test` can load it with a fake client.
 */
import { CATEGORY_LABELS } from "./categories.js";
import { PAGE_PATH, isKnowYourCity } from "./knowYourCity.js";
import { mountainDay } from "./gameEvents.js";

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MAX_SLUG = 60;
export const MAX_TITLE = 120;
export const MAX_BLOCKS = 100;
export const BLOCK_TYPES = ["heading", "text", "button", "game", "headlines", "ask", "newsletter", "sponsor"];
export const BLOCK_LABELS = { heading: "Heading", text: "Text", button: "Button Link", game: "Game Card", headlines: "Latest Headlines", ask: "Ask the Newsroom", newsletter: "Newsletter Signup", sponsor: "Sponsor Message" };
export const ASK_HEADING = "Ask the Newsroom";
export const MAX_ASK_HEADING = 200;
export const MAX_ASK_INTRO = 500;
export const NEWSLETTER_HEADING = "Get Our Newsletter";
export const NEWSLETTER_CONSENT = "By signing up, you agree that we may email you our newsletter. You can ask us to stop at any time.";
export const MAX_NEWSLETTER_HEADING = 200;
export const MAX_NEWSLETTER_CONSENT = 300;
export const SPONSOR_LABEL = "Paid sponsor";
export const MAX_SPONSOR_NAME = 80;
export const MAX_SPONSOR_MESSAGE = 300;
export const HEADLINES_DEFAULT = 5;
export const HEADLINES_MAX = 10;

/** Top-level addresses the site already uses (every folder and file name in src/app, the proxy's and Next's own). sitePages.test.mjs fails if a new folder in src/app is missing here. */
export const RESERVED_SLUGS = [
  "admin", "api", "login", "register", "reset-password", "logout", "signin", "signup", "account", "profile",
  "games", "know-your-city", "fact-fiction-satire", "what-happens-next", "daily-news-quiz",
  "icon", "apple-icon", "favicon", "robots", "sitemap", "manifest", "_next", "static", "public", "newspaper-demo", "events",
  "dashboard", "leaderboard", "how-points-work", "help", // the player area (docs/GAME_LAYER_PLAN.md): kept free so a built page cannot take them
];

const COLUMNS = "id,slug,title,status,blocks,published_at,created_at,updated_at";

/** { ok: true, slug } (trimmed, lower-cased) or { ok: false, error } in plain words. */
export function checkSlug(value) {
  const slug = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!slug) return { ok: false, error: "Give the page an address (a slug), like about-us." };
  if (slug.length > MAX_SLUG) return { ok: false, error: `The address may be at most ${MAX_SLUG} characters.` };
  if (!SLUG_PATTERN.test(slug)) return { ok: false, error: "The address may use only lower-case letters, digits and single dashes, like about-us." };
  if (RESERVED_SLUGS.includes(slug)) return { ok: false, error: `"${slug}" is already an address on the site. Choose another.` };
  return { ok: true, slug };
}

export function checkTitle(value) {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title) return { ok: false, error: "Give the page a title." };
  if (title.length > MAX_TITLE) return { ok: false, error: `The title may be at most ${MAX_TITLE} characters.` };
  return { ok: true, title };
}

/** A button's address: a path on this site (starts with one "/") or an https:// address. */
export function checkHref(value) {
  const href = typeof value === "string" ? value.trim() : "";
  if (!href) return { ok: false, error: "A button needs an address." };
  if (href.length > 500 || /[\s\\]/.test(href)) return { ok: false, error: "That button address is not valid." };
  if (href.startsWith("/")) {
    if (href.startsWith("//")) return { ok: false, error: "A button address must start with one / (a path on this site) or https://." };
    return { ok: true, href };
  }
  if (/^https:\/\//i.test(href)) {
    try {
      const u = new URL(href);
      if (u.protocol === "https:" && u.hostname && !u.username && !u.password) return { ok: true, href };
    } catch { /* falls through */ }
    return { ok: false, error: "That https:// address is not valid." };
  }
  return { ok: false, error: "A button address must start with / (a path on this site) or https://." };
}

/** A real calendar date written YYYY-MM-DD ("2026-02-30" is not one: Date would quietly move it to March). */
export function isRealDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/**
 * Is a Sponsor Message block running on `today` (a Mountain-time YYYY-MM-DD)?
 * Both its dates count. The dates stay as text and are compared as text, which
 * orders correctly for YYYY-MM-DD and cannot slip a day the way Date can.
 * Anything unreadable is "not running".
 */
export function isSponsorRunning(block, today = mountainDay()) {
  if (!block || block.type !== "sponsor" || !isRealDay(block.start) || !isRealDay(block.end) || !isRealDay(today)) return false;
  return block.start <= today && today <= block.end;
}

/** A sponsor's link: an https:// address only (a path on this site is refused). */
function checkSponsorLink(value) {
  const href = typeof value === "string" ? value.trim() : "";
  if (!href) return { ok: false, error: "A Sponsor Message block needs a link." };
  if (!/^https:\/\//i.test(href)) return { ok: false, error: "A Sponsor Message link must start with https://." };
  const res = checkHref(href);
  return res.ok ? res : { ok: false, error: "That Sponsor Message link is not a valid https:// address." };
}

/** One block, cleaned: { ok: true, block } or { ok: false, error }. Only the fields its type uses are kept. */
export function checkBlock(block) {
  if (!block || typeof block !== "object" || Array.isArray(block)) return { ok: false, error: "A block is not in a shape the page builder knows." };
  const str = (v) => (typeof v === "string" ? v.trim() : "");
  if (block.type === "heading") {
    const text = str(block.text);
    if (!text) return { ok: false, error: "A heading needs text." };
    if (text.length > 200) return { ok: false, error: "A heading may be at most 200 characters." };
    return { ok: true, block: { type: "heading", text } };
  }
  if (block.type === "text") {
    const text = typeof block.text === "string" ? block.text.replace(/\r\n?/g, "\n").trim() : "";
    if (!text) return { ok: false, error: "A text block needs text." };
    if (text.length > 5000) return { ok: false, error: "A text block may be at most 5,000 characters." };
    return { ok: true, block: { type: "text", text } };
  }
  if (block.type === "button") {
    const label = str(block.label);
    if (!label) return { ok: false, error: "A button needs a label." };
    if (label.length > 80) return { ok: false, error: "A button label may be at most 80 characters." };
    const href = checkHref(block.href);
    if (!href.ok) return href;
    return { ok: true, block: { type: "button", label, href: href.href } };
  }
  if (block.type === "game") {
    const n = typeof block.gameId === "string" && /^\d+$/.test(block.gameId.trim()) ? Number(block.gameId) : block.gameId;
    if (!Number.isInteger(n) || n <= 0) return { ok: false, error: "A game card needs a game. Pick one from the list." };
    return { ok: true, block: { type: "game", gameId: n } };
  }
  if (block.type === "headlines") {
    const raw = block.count === undefined || block.count === null || block.count === "" ? HEADLINES_DEFAULT : block.count;
    const count = typeof raw === "string" && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
    if (!Number.isInteger(count) || count < 1 || count > HEADLINES_MAX) return { ok: false, error: `Latest headlines needs a count from 1 to ${HEADLINES_MAX}.` };
    const category = block.category === undefined || block.category === null || block.category === "" ? "all" : block.category;
    if (category !== "all" && !(typeof category === "string" && Object.hasOwn(CATEGORY_LABELS, category))) return { ok: false, error: "Latest headlines has a category the site does not know. Pick one from the list, or All." };
    return { ok: true, block: { type: "headlines", count, category } };
  }
  if (block.type === "ask") {
    const heading = str(block.heading);
    if (!heading) return { ok: false, error: "An Ask the Newsroom block needs a heading." };
    if (heading.length > MAX_ASK_HEADING) return { ok: false, error: `An Ask the Newsroom heading may be at most ${MAX_ASK_HEADING} characters.` };
    const intro = typeof block.intro === "string" ? block.intro.replace(/\r\n?/g, "\n").trim() : "";
    if (intro.length > MAX_ASK_INTRO) return { ok: false, error: `An Ask the Newsroom introduction may be at most ${MAX_ASK_INTRO} characters.` };
    return { ok: true, block: intro ? { type: "ask", heading, intro } : { type: "ask", heading } };
  }
  if (block.type === "newsletter") {
    const heading = str(block.heading);
    if (!heading) return { ok: false, error: "A Newsletter Signup block needs a heading." };
    if (heading.length > MAX_NEWSLETTER_HEADING) return { ok: false, error: `A Newsletter Signup heading may be at most ${MAX_NEWSLETTER_HEADING} characters.` };
    const consent = typeof block.consent === "string" ? block.consent.replace(/\s+/g, " ").trim() : "";
    if (!consent) return { ok: false, error: "A Newsletter Signup block needs a consent sentence, so readers know what they are agreeing to." };
    if (consent.length > MAX_NEWSLETTER_CONSENT) return { ok: false, error: `A Newsletter Signup consent sentence may be at most ${MAX_NEWSLETTER_CONSENT} characters.` };
    return { ok: true, block: { type: "newsletter", heading, consent } };
  }
  if (block.type === "sponsor") {
    const name = str(block.name).replace(/\s+/g, " ");
    if (!name) return { ok: false, error: "A Sponsor Message block needs a business name." };
    if (name.length > MAX_SPONSOR_NAME) return { ok: false, error: `A Sponsor Message business name may be at most ${MAX_SPONSOR_NAME} characters.` };
    const message = typeof block.message === "string" ? block.message.replace(/\s+/g, " ").trim() : "";
    if (!message) return { ok: false, error: "A Sponsor Message block needs a message." };
    if (message.length > MAX_SPONSOR_MESSAGE) return { ok: false, error: `A Sponsor Message may be at most ${MAX_SPONSOR_MESSAGE} characters.` };
    const href = checkSponsorLink(block.href);
    if (!href.ok) return href;
    const start = str(block.start);
    const end = str(block.end);
    if (!start) return { ok: false, error: "A Sponsor Message block needs a Start Date." };
    if (!end) return { ok: false, error: "A Sponsor Message block needs an End Date." };
    if (!isRealDay(start)) return { ok: false, error: "A Sponsor Message Start Date is not a real date." };
    if (!isRealDay(end)) return { ok: false, error: "A Sponsor Message End Date is not a real date." };
    if (end < start) return { ok: false, error: "A Sponsor Message End Date may not be before its Start Date." };
    return { ok: true, block: { type: "sponsor", name, message, href: href.href, start, end } };
  }
  return { ok: false, error: "A block must be a heading, text, button link, game card, latest headlines, Ask the Newsroom, Newsletter Signup or Sponsor Message." };
}

/** Every block, cleaned. The error names the block's place ("Block 2: A heading needs text."). */
export function checkBlocks(blocks) {
  if (!Array.isArray(blocks)) return { ok: false, error: "The page's blocks are not a list." };
  if (blocks.length > MAX_BLOCKS) return { ok: false, error: `A page may have at most ${MAX_BLOCKS} blocks.` };
  const out = [];
  for (let i = 0; i < blocks.length; i++) {
    const res = checkBlock(blocks[i]);
    if (!res.ok) return { ok: false, error: `Block ${i + 1}: ${res.error}` };
    out.push(res.block);
  }
  return { ok: true, blocks: out };
}

/** Move the block at `index` up (-1) or down (+1). Returns { ok, blocks } or { ok: false, error }; nothing is changed in place. */
export function moveBlock(blocks, index, direction) {
  if (!Array.isArray(blocks) || !Number.isInteger(index) || index < 0 || index >= blocks.length) return { ok: false, error: "No such block." };
  const to = index + (direction < 0 ? -1 : 1);
  if (to < 0 || to >= blocks.length) return { ok: false, error: direction < 0 ? "That block is already first." : "That block is already last." };
  const next = [...blocks];
  [next[index], next[to]] = [next[to], next[index]];
  return { ok: true, blocks: next };
}

/** Remove the block at `index`. Returns { ok, blocks } or { ok: false, error }. */
export function removeBlock(blocks, index) {
  if (!Array.isArray(blocks) || !Number.isInteger(index) || index < 0 || index >= blocks.length) return { ok: false, error: "No such block." };
  return { ok: true, blocks: blocks.filter((_, i) => i !== index) };
}

/** What a new block of this type starts as in the editor. */
export function blankBlock(type) {
  if (type === "heading") return { type, text: "" };
  if (type === "text") return { type, text: "" };
  if (type === "button") return { type, label: "", href: "" };
  if (type === "game") return { type, gameId: "" };
  if (type === "headlines") return { type, count: HEADLINES_DEFAULT, category: "all" };
  if (type === "ask") return { type, heading: ASK_HEADING, intro: "" };
  if (type === "newsletter") return { type, heading: NEWSLETTER_HEADING, consent: NEWSLETTER_CONSENT };
  if (type === "sponsor") return { type, name: "", message: "", href: "", start: "", end: "" };
  return null;
}

/** The blocks a reader may see today: a Sponsor Message outside its dates is left out. */
export function withoutEndedSponsors(blocks, today = mountainDay()) {
  if (!Array.isArray(blocks)) return [];
  return blocks.filter((b) => b?.type !== "sponsor" || isSponsorRunning(b, today));
}

/** The type a reader sees for a game: Know Your City, Quiz, Prediction, Poll, or Fact, Fiction, or Satire. */
export function gameTypeLabel(game) {
  if (isKnowYourCity(game)) return "Know Your City";
  return { quiz: "Quiz", predict: "Prediction", poll: "Poll", satire: "Fact, Fiction, or Satire" }[game?.type] || "Game";
}

/** What a game card shows for one published games row: { type, title, href } (href is "" when the game has no public page yet). */
export function gameCardOf(game) {
  const type = gameTypeLabel(game);
  const t = game?.payload && typeof game.payload.title === "string" ? game.payload.title.trim() : "";
  return { type, title: t || type, href: isKnowYourCity(game) ? PAGE_PATH : "" };
}

async function publishedGame(supabase, id) {
  const { data, error } = await supabase.from("games").select("id,type,status,payload").eq("id", id).eq("status", "published").maybeSingle();
  if (error) return { error: error.message };
  return { game: data || null };
}

/** Every game card on the page must name a published game. { ok: true } or { ok: false, error } naming the block. */
export async function checkGamesPublished(supabase, blocks) {
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].type !== "game") continue;
    const res = await publishedGame(supabase, blocks[i].gameId);
    if (res.error) return { ok: false, error: `could not check game ${blocks[i].gameId}: ${res.error}` };
    if (!res.game) return { ok: false, error: `Block ${i + 1}: that game is not published. Pick a published game.` };
  }
  return { ok: true };
}

/**
 * Fill in the live content of a page's blocks for showing: a game card gets
 * `card` ({ type, title, href }), and is left out when its game is no longer
 * published; latest headlines gets `stories`. A failed read leaves that block
 * out (and says so on the server log), never breaking the rest of the page.
 */
export async function resolveBlocks(supabase, blocks) {
  if (!Array.isArray(blocks)) return [];
  const out = [];
  for (const b of blocks) {
    if (b?.type === "game") {
      try {
        const res = await publishedGame(supabase, b.gameId);
        if (res.error) throw new Error(res.error);
        if (res.game) out.push({ ...b, card: gameCardOf(res.game) });
      } catch (e) { console.error(`A game card (game ${b.gameId}) could not be read: ${e?.message || e}`); }
    } else if (b?.type === "headlines") {
      try {
        const count = Number.isInteger(b.count) && b.count >= 1 && b.count <= HEADLINES_MAX ? b.count : HEADLINES_DEFAULT;
        let q = supabase.from("stories").select("id,title,url,source,category,published_at").is("hidden_at", null);
        if (b.category && b.category !== "all" && Object.hasOwn(CATEGORY_LABELS, b.category)) q = q.eq("category", b.category);
        const { data, error } = await q.order("published_at", { ascending: false }).limit(count);
        if (error) throw new Error(error.message);
        out.push({ ...b, stories: data || [] });
      } catch (e) { console.error(`Latest headlines could not be read: ${e?.message || e}`); }
    } else out.push(b);
  }
  return out;
}

function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

function pageId(id) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function isTaken(error) {
  return error && (error.code === "23505" || /duplicate key|unique/i.test(error.message || ""));
}

/** Every page, newest change first. Returns { rows } or { error }. */
export async function listPages(supabase) {
  const { data, error } = await supabase.from("pages").select(COLUMNS).order("updated_at", { ascending: false });
  if (error) return { error: error.message };
  return { rows: data || [] };
}

/** One page by id: { page }, { missing: true } or { error }. */
export async function getPage(supabase, id) {
  const n = pageId(id);
  if (!n) return { missing: true };
  const { data, error } = await supabase.from("pages").select(COLUMNS).eq("id", n).maybeSingle();
  if (error) return { error: error.message };
  return data ? { page: data } : { missing: true };
}

/** The public read: a page by slug, only when published ({ page } or { missing: true } or { error }). With the public key the database itself refuses a draft too. */
export async function getPublishedPage(supabase, slug) {
  if (typeof slug !== "string" || !SLUG_PATTERN.test(slug)) return { missing: true };
  const { data, error } = await supabase.from("pages").select(COLUMNS).eq("slug", slug).eq("status", "published").maybeSingle();
  if (error) return { error: error.message };
  return data ? { page: data } : { missing: true };
}

/** A new, empty draft page. Returns { ok, page } or { ok: false, error }. */
export async function createPage(supabase, { title, slug } = {}) {
  const t = checkTitle(title);
  if (!t.ok) return t;
  const s = checkSlug(slug);
  if (!s.ok) return s;
  const taken = await supabase.from("pages").select("id").eq("slug", s.slug).maybeSingle();
  if (taken.error) return { ok: false, error: `could not check the address: ${taken.error.message}` };
  if (taken.data) return { ok: false, error: `The address "${s.slug}" is already used by another page.` };
  const ins = await supabase.from("pages").insert({ title: t.title, slug: s.slug, status: "draft", blocks: [] }).select(COLUMNS);
  if (ins.error) return { ok: false, error: isTaken(ins.error) ? `The address "${s.slug}" is already used by another page.` : `could not create the page: ${ins.error.message}` };
  const row = ins.data?.[0];
  if (!ins.data || ins.data.length !== 1 || row.slug !== s.slug || row.title !== t.title) return { ok: false, error: "the new page was not saved" };
  return { ok: true, page: row };
}

/**
 * Save a page's title, slug and blocks, then read the row back. `expectedUpdatedAt`
 * (the page's `updated_at` when the editor opened) makes the save refuse when
 * someone else saved in between. A published page keeps its status.
 */
export async function savePage(supabase, id, { title, slug, blocks, expectedUpdatedAt, now = Date.now() } = {}) {
  const n = pageId(id);
  if (!n) return { ok: false, error: "no such page" };
  const t = checkTitle(title);
  if (!t.ok) return t;
  const s = checkSlug(slug);
  if (!s.ok) return s;
  const b = checkBlocks(blocks);
  if (!b.ok) return b;
  const g = await checkGamesPublished(supabase, b.blocks);
  if (!g.ok) return g;
  const found = await supabase.from("pages").select(COLUMNS).eq("id", n).maybeSingle();
  if (found.error) return { ok: false, error: `could not read page ${n}: ${found.error.message}` };
  if (!found.data) return { ok: false, error: `page ${n} does not exist` };
  if (expectedUpdatedAt && expectedUpdatedAt !== found.data.updated_at) return { ok: false, error: "This page was changed since you opened it. Reload it, then make your change again." };
  if (s.slug !== found.data.slug) {
    const taken = await supabase.from("pages").select("id").eq("slug", s.slug).maybeSingle();
    if (taken.error) return { ok: false, error: `could not check the address: ${taken.error.message}` };
    if (taken.data) return { ok: false, error: `The address "${s.slug}" is already used by another page.` };
  }
  const patch = { title: t.title, slug: s.slug, blocks: b.blocks, updated_at: new Date(now).toISOString() };
  const up = await supabase.from("pages").update(patch).eq("id", n).eq("updated_at", found.data.updated_at).select(COLUMNS);
  if (up.error) return { ok: false, error: isTaken(up.error) ? `The address "${s.slug}" is already used by another page.` : `could not save page ${n}: ${up.error.message}` };
  const row = up.data?.[0];
  if (!up.data || up.data.length !== 1) return { ok: false, error: `page ${n} was not saved (it changed underneath this save)` };
  if (row.title !== patch.title || row.slug !== patch.slug || canonical(row.blocks) !== canonical(patch.blocks)) return { ok: false, error: `page ${n} was not saved as written` };
  return { ok: true, page: row, previousSlug: found.data.slug };
}

async function setStatus(supabase, id, to, now) {
  const n = pageId(id);
  if (!n) return { ok: false, error: "no such page" };
  const from = to === "published" ? "draft" : "published";
  const found = await supabase.from("pages").select(COLUMNS).eq("id", n).maybeSingle();
  if (found.error) return { ok: false, error: `could not read page ${n}: ${found.error.message}` };
  if (!found.data) return { ok: false, error: `page ${n} does not exist` };
  if (found.data.status !== from) return { ok: false, error: `page ${n} is ${found.data.status}, not ${from}` };
  const patch = { status: to, published_at: to === "published" ? new Date(now).toISOString() : null, updated_at: new Date(now).toISOString() };
  const up = await supabase.from("pages").update(patch).eq("id", n).eq("status", from).select(COLUMNS);
  if (up.error) return { ok: false, error: `could not ${to === "published" ? "publish" : "unpublish"} page ${n}: ${up.error.message}` };
  if (!up.data || up.data.length !== 1 || up.data[0].status !== to) return { ok: false, error: `page ${n} was not changed (it changed underneath this click)` };
  return { ok: true, page: up.data[0] };
}

/** draft -> published. Refuses a page with nothing on it. */
export async function publishPage(supabase, id, { now = Date.now() } = {}) {
  const got = await getPage(supabase, id);
  if (got.error) return { ok: false, error: got.error };
  if (got.page && (!Array.isArray(got.page.blocks) || got.page.blocks.length === 0)) return { ok: false, error: "Add at least one block before publishing." };
  return setStatus(supabase, id, "published", now);
}

/** published -> draft, so the address shows "Page not found" again. */
export const unpublishPage = (supabase, id, { now = Date.now() } = {}) => setStatus(supabase, id, "draft", now);
