import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import {
  BLOCK_TYPES, checkSlug, checkTitle, checkHref, checkBlock, checkBlocks, moveBlock, removeBlock, blankBlock, RESERVED_SLUGS,
  checkGamesPublished, resolveBlocks, gameCardOf, gameTypeLabel, listPages, getPage, getPublishedPage, createPage, savePage, publishPage, unpublishPage,
} from "./sitePages.js";

/** A tiny in-memory `pages` table with the query shapes this module uses (unique slug included). */
function fakeDb(rows = [], { failWrite = false, loseUpdate = false, failRead = false, alter = false } = {}) {
  const t = rows.map((r) => structuredClone(r));
  let nextId = Math.max(0, ...t.map((r) => r.id)) + 1;
  return {
    rows: t,
    from() {
      const q = { op: "select", eq: [], patch: null, row: null };
      const b = {
        select() { return b; },
        insert(r) { q.op = "insert"; q.row = r; return b; },
        update(p) { q.op = "update"; q.patch = p; return b; },
        eq(c, v) { q.eq.push([c, v]); return b; },
        order() { return b; },
        maybeSingle() { q.single = true; return b; },
        then(res, rej) { return Promise.resolve(run()).then(res, rej); },
      };
      const run = () => {
        if (failRead && q.op === "select") return { data: null, error: { message: "down" } };
        const hit = t.filter((r) => q.eq.every(([c, v]) => r[c] === v));
        if (q.op === "insert") {
          if (failWrite) return { data: null, error: { message: "boom" } };
          if (t.some((r) => r.slug === q.row.slug)) return { data: null, error: { code: "23505", message: "duplicate key" } };
          const row = { id: nextId++, published_at: null, created_at: "2026-12-18T10:00:00Z", updated_at: "2026-12-18T10:00:00Z", ...q.row };
          t.push(row);
          return { data: [structuredClone(row)], error: null };
        }
        if (q.op === "update") {
          if (failWrite) return { data: null, error: { message: "boom" } };
          if (loseUpdate) return { data: [], error: null };
          if (q.patch.slug && t.some((r) => r.slug === q.patch.slug && !hit.includes(r))) return { data: null, error: { code: "23505", message: "duplicate key" } };
          hit.forEach((r) => Object.assign(r, q.patch));
          return { data: hit.map((r) => structuredClone(alter ? { ...r, title: "changed" } : r)), error: null };
        }
        return q.single ? { data: hit[0] ? structuredClone(hit[0]) : null, error: null } : { data: structuredClone(hit), error: null };
      };
      return b;
    },
  };
}

const page = (extra = {}) => ({ id: 1, slug: "about", title: "About", status: "draft", blocks: [{ type: "heading", text: "Hi" }], published_at: null, created_at: "2026-12-18T10:00:00Z", updated_at: "2026-12-18T10:00:00Z", ...extra });

test("checkSlug accepts plain addresses and trims and lower-cases them", () => {
  assert.deepEqual(checkSlug("about"), { ok: true, slug: "about" });
  assert.deepEqual(checkSlug("  About-Us-2 "), { ok: true, slug: "about-us-2" });
});

test("checkSlug refuses empty, bad characters, dashes in the wrong place and long ones", () => {
  for (const bad of ["", "   ", undefined, null, 5, "a b", "a/b", "a_b", "-a", "a-", "a--b", "é", "a.b", "../x", "x".repeat(61)]) {
    assert.equal(checkSlug(bad).ok, false, String(bad));
    assert.match(checkSlug(bad).error, /\S/);
  }
});

test("checkSlug refuses every address the site already uses", () => {
  for (const r of ["admin", "api", "know-your-city", "login", "games", "ADMIN"]) assert.equal(checkSlug(r).ok, false, r);
  assert.match(checkSlug("admin").error, /already an address/);
});

test("every top-level folder and file in src/app is a reserved address", () => {
  const taken = readdirSync(new URL("../app/", import.meta.url), { withFileTypes: true })
    .filter((e) => !e.name.startsWith("[") && !e.name.startsWith("_"))
    .map((e) => (e.isDirectory() ? e.name : e.name.replace(/\.[^.]+$/, "")))
    .filter((n) => n !== "page" && n !== "layout" && n !== "globals");
  for (const name of taken) assert.ok(RESERVED_SLUGS.includes(name), `${name} is missing from RESERVED_SLUGS`);
});

test("checkTitle needs a title of sensible length", () => {
  assert.deepEqual(checkTitle(" About "), { ok: true, title: "About" });
  assert.equal(checkTitle("").ok, false);
  assert.equal(checkTitle("x".repeat(121)).ok, false);
});

test("checkHref takes a path on this site or an https address and nothing else", () => {
  for (const good of ["/", "/know-your-city", "/a/b?x=1", "https://example.com", "https://example.com/a?b=c"]) assert.equal(checkHref(good).ok, true, good);
  for (const bad of ["", "http://example.com", "javascript:alert(1)", "data:text/html,x", "//evil.com", "/\\evil.com", "mailto:a@b.c", "ftp://x.y", "example.com", "https://", "https://user:pw@example.com", "/a b", "https://exa mple.com"]) {
    assert.equal(checkHref(bad).ok, false, bad);
  }
});

test("a heading block needs text", () => {
  assert.deepEqual(checkBlock({ type: "heading", text: " Hello ", extra: 1 }), { ok: true, block: { type: "heading", text: "Hello" } });
  assert.equal(checkBlock({ type: "heading", text: "  " }).ok, false);
  assert.equal(checkBlock({ type: "heading" }).ok, false);
  assert.equal(checkBlock({ type: "heading", text: "x".repeat(201) }).ok, false);
});

test("a text block needs text, keeps its paragraphs and stores HTML only as plain characters", () => {
  const res = checkBlock({ type: "text", text: "One\r\n\r\nTwo <b>bold</b>" });
  assert.deepEqual(res, { ok: true, block: { type: "text", text: "One\n\nTwo <b>bold</b>" } });
  assert.equal(checkBlock({ type: "text", text: "" }).ok, false);
  assert.equal(checkBlock({ type: "text", text: "x".repeat(5001) }).ok, false);
});

test("a button block needs a label and a good address", () => {
  assert.deepEqual(checkBlock({ type: "button", label: " Go ", href: "/know-your-city" }), { ok: true, block: { type: "button", label: "Go", href: "/know-your-city" } });
  assert.equal(checkBlock({ type: "button", label: "", href: "/x" }).ok, false);
  assert.equal(checkBlock({ type: "button", label: "Go", href: "javascript:alert(1)" }).ok, false);
  assert.equal(checkBlock({ type: "button", label: "Go", href: "http://x.com" }).ok, false);
  assert.equal(checkBlock({ type: "button", label: "x".repeat(81), href: "/x" }).ok, false);
});

test("an unknown or malformed block is refused", () => {
  for (const bad of [null, "x", [], 5, {}, { type: "image", src: "x" }, { type: "html", text: "<b>" }]) assert.equal(checkBlock(bad).ok, false);
});

test("checkBlocks cleans a list and names the block that is wrong", () => {
  assert.deepEqual(checkBlocks([]), { ok: true, blocks: [] });
  const bad = checkBlocks([{ type: "heading", text: "A" }, { type: "button", label: "Go", href: "nope" }]);
  assert.equal(bad.ok, false);
  assert.match(bad.error, /^Block 2: /);
  assert.equal(checkBlocks("x").ok, false);
  assert.equal(checkBlocks(new Array(101).fill({ type: "heading", text: "A" })).ok, false);
});

test("moveBlock swaps neighbours, refuses the ends and leaves its input alone", () => {
  const list = [{ type: "heading", text: "A" }, { type: "heading", text: "B" }, { type: "heading", text: "C" }];
  const down = moveBlock(list, 0, 1);
  assert.deepEqual(down.blocks.map((b) => b.text), ["B", "A", "C"]);
  assert.deepEqual(moveBlock(list, 2, -1).blocks.map((b) => b.text), ["A", "C", "B"]);
  assert.deepEqual(list.map((b) => b.text), ["A", "B", "C"]);
  assert.equal(moveBlock(list, 0, -1).ok, false);
  assert.equal(moveBlock(list, 2, 1).ok, false);
  assert.equal(moveBlock(list, 5, 1).ok, false);
  assert.equal(moveBlock(list, 1.5, 1).ok, false);
});

test("removeBlock drops one block and refuses a place that is not there", () => {
  const list = [{ type: "heading", text: "A" }, { type: "heading", text: "B" }];
  assert.deepEqual(removeBlock(list, 0).blocks, [{ type: "heading", text: "B" }]);
  assert.equal(list.length, 2);
  assert.equal(removeBlock(list, 2).ok, false);
  assert.equal(removeBlock(list, -1).ok, false);
});

test("blankBlock starts each type empty and refuses others", () => {
  assert.deepEqual(blankBlock("button"), { type: "button", label: "", href: "" });
  assert.equal(checkBlock(blankBlock("heading")).ok, false);
  assert.equal(blankBlock("video"), null);
});

test("createPage makes a draft and reads it back; a bad or taken address is refused and nothing is written", async () => {
  const db = fakeDb([page()]);
  const ok = await createPage(db, { title: "Contact", slug: "Contact" });
  assert.equal(ok.ok, true);
  assert.equal(ok.page.status, "draft");
  assert.equal(ok.page.slug, "contact");
  assert.deepEqual(ok.page.blocks, []);
  assert.equal(db.rows.length, 2);
  for (const slug of ["about", "admin", "bad slug", ""]) {
    const res = await createPage(db, { title: "X", slug });
    assert.equal(res.ok, false, slug);
  }
  assert.equal((await createPage(db, { title: "", slug: "fine" })).ok, false);
  assert.equal(db.rows.length, 2);
  assert.match((await createPage(db, { title: "X", slug: "about" })).error, /already used/);
});

test("createPage says so when the database refuses or the write cannot be read back", async () => {
  assert.match((await createPage(fakeDb([], { failWrite: true }), { title: "X", slug: "x" })).error, /could not create/);
});

test("savePage saves title, address and blocks in order and reads them back", async () => {
  const db = fakeDb([page()]);
  const blocks = [{ type: "heading", text: "H" }, { type: "text", text: "T" }, { type: "button", label: "Go", href: "https://example.com" }];
  const res = await savePage(db, 1, { title: "About us", slug: "about-us", blocks, now: Date.parse("2026-12-18T12:00:00Z") });
  assert.equal(res.ok, true);
  assert.equal(res.previousSlug, "about");
  assert.deepEqual(db.rows[0].blocks, blocks);
  assert.equal(db.rows[0].slug, "about-us");
  assert.equal(db.rows[0].updated_at, "2026-12-18T12:00:00.000Z");
  assert.deepEqual((await getPage(db, 1)).page.blocks, blocks);
});

test("savePage refuses bad blocks, bad or taken addresses and unknown pages, writing nothing", async () => {
  const db = fakeDb([page(), page({ id: 2, slug: "other" })]);
  const before = structuredClone(db.rows);
  const cases = [
    [1, { title: "A", slug: "about", blocks: [{ type: "button", label: "Go", href: "javascript:x" }] }],
    [1, { title: "A", slug: "other", blocks: [] }],
    [1, { title: "A", slug: "login", blocks: [] }],
    [1, { title: "", slug: "about", blocks: [] }],
    [99, { title: "A", slug: "about", blocks: [] }],
    ["x", { title: "A", slug: "about", blocks: [] }],
  ];
  for (const [id, fields] of cases) assert.equal((await savePage(db, id, fields)).ok, false);
  assert.deepEqual(db.rows, before);
});

test("savePage refuses when the page changed since it was opened, or the write is lost or altered", async () => {
  const fields = { title: "A", slug: "about", blocks: [] };
  assert.match((await savePage(fakeDb([page()]), 1, { ...fields, expectedUpdatedAt: "2020-01-01T00:00:00Z" })).error, /changed since you opened/);
  assert.equal((await savePage(fakeDb([page()], { loseUpdate: true }), 1, fields)).ok, false);
  assert.match((await savePage(fakeDb([page()], { alter: true }), 1, fields)).error, /not saved as written/);
  assert.match((await savePage(fakeDb([page()], { failWrite: true }), 1, fields)).error, /could not save/);
  assert.match((await savePage(fakeDb([page()], { failRead: true }), 1, fields)).error, /could not read/);
});

test("publish makes a draft public and unpublish takes it back", async () => {
  const db = fakeDb([page()]);
  const now = Date.parse("2026-12-18T12:00:00Z");
  const pub = await publishPage(db, 1, { now });
  assert.equal(pub.ok, true);
  assert.equal(db.rows[0].status, "published");
  assert.equal(db.rows[0].published_at, "2026-12-18T12:00:00.000Z");
  assert.equal((await getPublishedPage(db, "about")).page.id, 1);
  assert.match((await publishPage(db, 1)).error, /is published, not draft/);
  const un = await unpublishPage(db, 1, { now });
  assert.equal(un.ok, true);
  assert.equal(db.rows[0].status, "draft");
  assert.equal(db.rows[0].published_at, null);
  assert.equal((await getPublishedPage(db, "about")).missing, true);
  assert.match((await unpublishPage(db, 1)).error, /is draft, not published/);
});

test("publish refuses an empty page, a missing page and a lost write", async () => {
  assert.match((await publishPage(fakeDb([page({ blocks: [] })]), 1)).error, /at least one block/);
  assert.equal((await publishPage(fakeDb([]), 1)).ok, false);
  assert.equal((await publishPage(fakeDb([]), "x")).ok, false);
  assert.equal((await publishPage(fakeDb([page()], { loseUpdate: true }), 1)).ok, false);
  assert.equal((await publishPage(fakeDb([page()], { failWrite: true }), 1)).ok, false);
});

test("getPublishedPage never returns a draft, and refuses a slug that could not be one", async () => {
  const db = fakeDb([page()]);
  assert.equal((await getPublishedPage(db, "about")).missing, true);
  assert.equal((await getPublishedPage(db, "../x")).missing, true);
  assert.equal((await getPublishedPage(db, undefined)).missing, true);
  assert.ok((await getPublishedPage(fakeDb([page()], { failRead: true }), "about")).error);
});

test("listPages returns every page, and an error when the read fails", async () => {
  assert.equal((await listPages(fakeDb([page(), page({ id: 2, slug: "b" })]))).rows.length, 2);
  assert.ok((await listPages(fakeDb([], { failRead: true }))).error);
});

test("save, publish, edit, save: the time publish returns is the one the next save needs", async () => {
  const db = fakeDb([page()]);
  const fields = { title: "About", slug: "about", blocks: [{ type: "heading", text: "Hi" }] };
  const saved = await savePage(db, 1, { ...fields, now: Date.parse("2026-12-18T12:00:00Z"), expectedUpdatedAt: "2026-12-18T10:00:00Z" });
  assert.equal(saved.ok, true);
  const pub = await publishPage(db, 1, { now: Date.parse("2026-12-18T12:05:00Z") });
  assert.equal(pub.ok, true);
  assert.equal(pub.page.updated_at, "2026-12-18T12:05:00.000Z");
  // The time from the save alone is now stale; the one publish returned is accepted.
  const stale = await savePage(db, 1, { ...fields, expectedUpdatedAt: saved.page.updated_at });
  assert.match(stale.error, /changed since you opened/);
  const again = await savePage(db, 1, { ...fields, title: "About us", expectedUpdatedAt: pub.page.updated_at, now: Date.parse("2026-12-18T12:10:00Z") });
  assert.equal(again.ok, true);
});

/** A fake client with a `games` and a `stories` table next to a pages table (routes by table name). */
function multiDb({ games = [], stories = [], pages = [], failStories = false } = {}) {
  const pagesDb = fakeDb(pages);
  const simple = (rows, fail) => ({
    from() {
      const q = { eq: [], isNull: [], limit: null };
      const b = {
        select() { return b; },
        eq(c, v) { q.eq.push([c, v]); return b; },
        is(c, v) { q.isNull.push([c, v]); return b; },
        order() { return b; },
        limit(n) { q.limit = n; return b; },
        maybeSingle() { q.single = true; return b; },
        then(res, rej) {
          if (fail) return Promise.resolve({ data: null, error: { message: "down" } }).then(res, rej);
          let hit = rows.filter((r) => q.eq.every(([c, v]) => r[c] === v) && q.isNull.every(([c, v]) => (r[c] ?? null) === v));
          if (q.limit) hit = hit.slice(0, q.limit);
          return Promise.resolve({ data: q.single ? hit[0] || null : hit, error: null }).then(res, rej);
        },
      };
      return b;
    },
  });
  const g = simple(games), st = simple(stories, failStories);
  return { pages: pagesDb, from: (t) => (t === "games" ? g.from() : t === "stories" ? st.from() : pagesDb.from()) };
}

const kyc = (extra = {}) => ({ id: 7, type: "quiz", status: "published", payload: { local: true, title: "Denver Today", questions: [{ question: "q", options: ["a", "b"], answer: 0 }] }, ...extra });
const poll = (extra = {}) => ({ id: 8, type: "poll", status: "published", payload: { question: "Which?" }, ...extra });

test("a game block needs a game id and keeps only that", () => {
  assert.deepEqual(checkBlock({ type: "game", gameId: 7, extra: "x" }), { ok: true, block: { type: "game", gameId: 7 } });
  assert.deepEqual(checkBlock({ type: "game", gameId: "7" }), { ok: true, block: { type: "game", gameId: 7 } });
  for (const bad of ["", undefined, 0, -1, 1.5, "abc", null]) assert.equal(checkBlock({ type: "game", gameId: bad }).ok, false, String(bad));
  assert.match(checkBlock({ type: "game", gameId: "" }).error, /needs a game/);
});

test("a headlines block takes 1 to 10 (default 5) and a known category or all", () => {
  assert.deepEqual(checkBlock({ type: "headlines" }), { ok: true, block: { type: "headlines", count: 5, category: "all" } });
  assert.deepEqual(checkBlock({ type: "headlines", count: "3", category: "sci" }), { ok: true, block: { type: "headlines", count: 3, category: "sci" } });
  assert.equal(checkBlock({ type: "headlines", count: 10 }).ok, true);
  assert.equal(checkBlock({ type: "headlines", count: 1 }).ok, true);
  for (const bad of [0, 11, -2, 2.5, "x"]) assert.match(checkBlock({ type: "headlines", count: bad }).error, /1 to 10/, String(bad));
  assert.match(checkBlock({ type: "headlines", count: 5, category: "nope" }).error, /category/);
  assert.equal(checkBlock({ type: "headlines", count: 5, category: "toString" }).ok, false);
});

test("an Ask the Newsroom block needs a heading (200 at most) and keeps an optional introduction (500 at most)", () => {
  assert.deepEqual(checkBlock({ type: "ask", heading: " Ask the Newsroom ", intro: "" }), { ok: true, block: { type: "ask", heading: "Ask the Newsroom" } });
  assert.deepEqual(checkBlock({ type: "ask", heading: "Ask us", intro: " Tell us\r\nmore " }), { ok: true, block: { type: "ask", heading: "Ask us", intro: "Tell us\nmore" } });
  assert.match(checkBlock({ type: "ask", heading: "  " }).error, /needs a heading/);
  assert.equal(checkBlock({ type: "ask", heading: "x".repeat(200) }).ok, true);
  assert.match(checkBlock({ type: "ask", heading: "x".repeat(201) }).error, /200/);
  assert.equal(checkBlock({ type: "ask", heading: "Ask", intro: "x".repeat(500) }).ok, true);
  assert.match(checkBlock({ type: "ask", heading: "Ask", intro: "x".repeat(501) }).error, /500/);
  assert.deepEqual(blankBlock("ask"), { type: "ask", heading: "Ask the Newsroom", intro: "" });
  assert.ok(BLOCK_TYPES.includes("ask"));
});

test("a Newsletter Signup block needs a heading (200 at most) and a consent sentence (300 at most), and is never saved without one", () => {
  assert.deepEqual(checkBlock({ type: "newsletter", heading: " Get Our Newsletter ", consent: " By signing up,\n you agree. " }), { ok: true, block: { type: "newsletter", heading: "Get Our Newsletter", consent: "By signing up, you agree." } });
  assert.match(checkBlock({ type: "newsletter", heading: "  ", consent: "C" }).error, /needs a heading/);
  for (const bad of [undefined, "", "   ", 5]) assert.match(checkBlock({ type: "newsletter", heading: "H", consent: bad }).error, /consent sentence/, String(bad));
  assert.equal(checkBlock({ type: "newsletter", heading: "x".repeat(200), consent: "C" }).ok, true);
  assert.match(checkBlock({ type: "newsletter", heading: "x".repeat(201), consent: "C" }).error, /200/);
  assert.equal(checkBlock({ type: "newsletter", heading: "H", consent: "x".repeat(300) }).ok, true);
  assert.match(checkBlock({ type: "newsletter", heading: "H", consent: "x".repeat(301) }).error, /300/);
  assert.match(checkBlocks([{ type: "heading", text: "Hi" }, { type: "newsletter", heading: "H", consent: "" }]).error, /^Block 2: /);
  assert.deepEqual(blankBlock("newsletter"), { type: "newsletter", heading: "Get Our Newsletter", consent: "By signing up, you agree that we may email you our newsletter. You can ask us to stop at any time." });
  assert.equal(checkBlock(blankBlock("newsletter")).ok, true, "the starting block is valid");
  assert.ok(BLOCK_TYPES.includes("newsletter"));
});

test("blankBlock starts the new block types and the type list includes them", () => {
  assert.deepEqual(blankBlock("headlines"), { type: "headlines", count: 5, category: "all" });
  assert.equal(blankBlock("game").type, "game");
});

test("game types read the way readers see them, and only Know Your City has a Play page", () => {
  assert.deepEqual(gameCardOf(kyc()), { type: "Know Your City", title: "Denver Today", href: "/know-your-city" });
  assert.equal(gameCardOf(poll()).type, "Poll");
  assert.equal(gameCardOf(poll()).href, "");
  assert.equal(gameTypeLabel({ type: "predict" }), "Prediction");
  assert.equal(gameTypeLabel({ type: "satire" }), "Fact, Fiction, or Satire");
  assert.equal(gameTypeLabel({ type: "quiz", payload: { format: "headline" } }), "Quiz");
});

test("checkGamesPublished accepts a published game and refuses one that is not", async () => {
  const db = multiDb({ games: [kyc(), kyc({ id: 9, status: "draft" })] });
  assert.deepEqual(await checkGamesPublished(db, [{ type: "game", gameId: 7 }]), { ok: true });
  const bad = await checkGamesPublished(db, [{ type: "heading", text: "x" }, { type: "game", gameId: 9 }]);
  assert.equal(bad.ok, false);
  assert.match(bad.error, /Block 2: that game is not published/);
  assert.equal((await checkGamesPublished(db, [{ type: "game", gameId: 99 }])).ok, false);
});

test("savePage refuses a game card for a game that is not published, and saves a good one", async () => {
  const db = multiDb({ games: [kyc(), kyc({ id: 9, status: "retired" })], pages: [page()] });
  const bad = await savePage(db, 1, { title: "About", slug: "about", blocks: [{ type: "game", gameId: 9 }] });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /not published/);
  const good = await savePage(db, 1, { title: "About", slug: "about", blocks: [{ type: "game", gameId: 7 }, { type: "headlines", count: 3, category: "all" }] });
  assert.equal(good.ok, true);
  assert.deepEqual(good.page.blocks, [{ type: "game", gameId: 7 }, { type: "headlines", count: 3, category: "all" }]);
});

test("resolveBlocks fills a game card, leaves out an unpublished game and keeps the rest", async () => {
  const db = multiDb({ games: [kyc(), kyc({ id: 9, status: "retired" })] });
  const out = await resolveBlocks(db, [{ type: "heading", text: "Hi" }, { type: "game", gameId: 9 }, { type: "game", gameId: 7 }]);
  assert.equal(out.length, 2);
  assert.equal(out[0].type, "heading");
  assert.deepEqual(out[1].card, { type: "Know Your City", title: "Denver Today", href: "/know-your-city" });
});

test("resolveBlocks leaves hidden stories out of a headlines block", async () => {
  const stories = [1, 2, 3].map((n) => ({ id: n, title: `S${n}`, url: `https://x/${n}`, source: "Src", category: "sci", published_at: "2026-12-18T10:00:00Z", hidden_at: n === 2 ? "2026-12-18T11:00:00Z" : null }));
  const out = await resolveBlocks(multiDb({ stories }), [{ type: "headlines", count: 5, category: "all" }]);
  assert.deepEqual(out[0].stories.map((s) => s.id), [1, 3]);
});

test("resolveBlocks reads the newest stories for headlines, by category and count, and survives a failed read", async () => {
  const stories = [1, 2, 3, 4].map((n) => ({ id: n, title: `S${n}`, url: `https://x/${n}`, source: "Src", category: n % 2 ? "sci" : "pol", published_at: "2026-12-18T10:00:00Z" }));
  const db = multiDb({ stories });
  const all = await resolveBlocks(db, [{ type: "headlines", count: 3, category: "all" }]);
  assert.equal(all[0].stories.length, 3);
  const sci = await resolveBlocks(db, [{ type: "headlines", count: 5, category: "sci" }]);
  assert.deepEqual(sci[0].stories.map((s) => s.id), [1, 3]);
  const down = await resolveBlocks(multiDb({ failStories: true }), [{ type: "heading", text: "Hi" }, { type: "headlines", count: 5, category: "all" }]);
  assert.deepEqual(down, [{ type: "heading", text: "Hi" }]);
});

// ---- Sponsor Message (PP-102) ----
import { isRealDay, isSponsorRunning, withoutEndedSponsors } from "./sitePages.js";
import { mountainDay } from "./gameEvents.js";

const sponsor = (over = {}) => ({ type: "sponsor", name: "Joe's Diner", message: "Best pie in town.", href: "https://example.com", start: "2026-07-10", end: "2026-07-12", ...over });

test("sponsor: a good block is kept as written, and is in the Add Block list", () => {
  assert.ok(BLOCK_TYPES.includes("sponsor"));
  const r = checkBlock({ ...sponsor(), extra: "x" });
  assert.deepEqual(r, { ok: true, block: sponsor() });
  assert.deepEqual(blankBlock("sponsor"), { type: "sponsor", name: "", message: "", href: "", start: "", end: "" });
});

test("sponsor: every missing or bad field is refused in plain words, naming the block", () => {
  for (const [over, re] of [
    [{ name: " " }, /business name/], [{ name: "x".repeat(81) }, /80/],
    [{ message: "" }, /needs a message/], [{ message: "x".repeat(301) }, /300/],
    [{ href: "" }, /needs a link/], [{ href: "/know-your-city" }, /https/], [{ href: "http://example.com" }, /https/], [{ href: "javascript:alert(1)" }, /https/], [{ href: "https://a b.com" }, /not a valid/],
    [{ start: "" }, /Start Date/], [{ end: "" }, /End Date/],
    [{ start: "2026-02-30" }, /not a real date/], [{ end: "2026-13-01" }, /not a real date/], [{ start: "07/10/2026" }, /not a real date/],
    [{ start: "2026-07-12", end: "2026-07-11" }, /before/],
  ]) {
    const r = checkBlocks([{ type: "heading", text: "h" }, sponsor(over)]);
    assert.equal(r.ok, false, JSON.stringify(over));
    assert.match(r.error, /^Block 2: /);
    assert.match(r.error, re, JSON.stringify(over));
  }
});

test("sponsor: one day (both dates the same) is allowed; HTML stays plain characters", () => {
  assert.equal(checkBlock(sponsor({ start: "2026-07-10", end: "2026-07-10" })).ok, true);
  const r = checkBlock(sponsor({ name: "<b>Hi</b>", message: "<script>x</script>" }));
  assert.equal(r.block.name, "<b>Hi</b>");
  assert.equal(r.block.message, "<script>x</script>");
});

test("isRealDay refuses 30 February and non-dates, allows 29 February in a leap year", () => {
  assert.equal(isRealDay("2026-02-30"), false);
  assert.equal(isRealDay("2026-02-29"), false);
  assert.equal(isRealDay("2028-02-29"), true);
  assert.equal(isRealDay("2026-7-1"), false);
  assert.equal(isRealDay(20260701), false);
});

test("sponsor runs on its Start Date and End Date in Mountain time, not the day before or after (summer and winter)", () => {
  // Summer (MDT, UTC-6): midnight Mountain on 10 July is 06:00Z.
  const day = (iso) => mountainDay(new Date(iso));
  const s = sponsor();
  assert.equal(isSponsorRunning(s, day("2026-07-10T05:59:59Z")), false); // 23:59:59 on 9 July
  assert.equal(isSponsorRunning(s, day("2026-07-10T06:00:00Z")), true);  // 00:00 on 10 July
  assert.equal(isSponsorRunning(s, day("2026-07-13T05:59:59Z")), true);  // 23:59:59 on 12 July
  assert.equal(isSponsorRunning(s, day("2026-07-13T06:00:00Z")), false); // 00:00 on 13 July
  // Winter (MST, UTC-7): midnight Mountain on 10 January is 07:00Z.
  const w = sponsor({ start: "2026-01-10", end: "2026-01-12" });
  assert.equal(isSponsorRunning(w, day("2026-01-10T06:59:59Z")), false);
  assert.equal(isSponsorRunning(w, day("2026-01-10T07:00:00Z")), true);
  assert.equal(isSponsorRunning(w, day("2026-01-13T06:59:59Z")), true);
  assert.equal(isSponsorRunning(w, day("2026-01-13T07:00:00Z")), false);
});

test("sponsor: an unreadable block or day is never running; other blocks are untouched by the filter", () => {
  assert.equal(isSponsorRunning(null, "2026-07-10"), false);
  assert.equal(isSponsorRunning(sponsor({ start: "bad" }), "2026-07-10"), false);
  assert.equal(isSponsorRunning(sponsor(), "nope"), false);
  const blocks = [{ type: "heading", text: "h" }, sponsor(), sponsor({ name: "Old", start: "2026-06-01", end: "2026-06-02" })];
  const shown = withoutEndedSponsors(blocks, "2026-07-11");
  assert.deepEqual(shown.map((b) => b.name ?? b.text), ["h", "Joe's Diner"]);
  assert.deepEqual(withoutEndedSponsors("x", "2026-07-11"), []);
});

test("sponsor: a page holding a finished message can still be saved", async () => {
  const db = fakeDb([{ id: 1, slug: "p", title: "P", status: "published", blocks: [], updated_at: "2026-12-18T10:00:00Z" }]);
  const old = sponsor({ start: "2020-01-01", end: "2020-01-02" });
  const r = await savePage(db, 1, { title: "P", slug: "p", blocks: [old], now: Date.parse("2026-12-28T12:00:00Z") });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.page.blocks, [old]);
});
