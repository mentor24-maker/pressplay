import { test } from "node:test";
import assert from "node:assert/strict";
import { publicGamePages } from "./publicGamePages.js";
import { GAMES } from "./games.js";

const q = () => ({ question: "Q?", options: ["a", "b"], answer: 0, explanation: "x" });
const row = (id, type, payload, published_at) => ({ id, type, status: "published", payload, created_at: published_at, published_at });
const predict = (id, question, at) => row(id, "predict", { question, options: ["yes", "no"], answer_date: "2099-01-01" }, at);

/** A tiny `games` table: eq / order / limit, resolving to { data, error }. */
function fakeDb(rows, { fail = null } = {}) {
  return {
    from() {
      const f = [];
      let ord = null;
      let lim = null;
      const b = {
        select() { return b; },
        eq(c, v) { f.push([c, v]); return b; },
        order(c, o) { ord = [c, o.ascending]; return b; },
        limit(n) { lim = n; return b; },
        then(res, rej) {
          if (fail) return Promise.resolve({ data: null, error: { message: fail } }).then(res, rej);
          let hit = rows.filter((r) => f.every(([c, v]) => r[c] === v));
          if (ord) hit = [...hit].sort((x, y) => (x[ord[0]] < y[ord[0]] ? 1 : -1) * (ord[1] ? -1 : 1));
          if (lim != null) hit = hit.slice(0, lim);
          return Promise.resolve({ data: hit, error: null }).then(res, rej);
        },
      };
      return b;
    },
  };
}

test("one line per playable game, in the games list's order", async () => {
  const lines = await publicGamePages(fakeDb([]));
  assert.deepEqual(lines.map((l) => l.slug), GAMES.filter((g) => g.href).map((g) => g.slug));
});

test("a playing game shows its id, title and published time", async () => {
  const db = fakeDb([row(7, "satire", { local: true, headlines: [{ headline: "A", answer: "fact" }, { headline: "B", answer: "satire" }], title: "Round one" }, "2026-12-18T15:00:00Z")]);
  const line = (await publicGamePages(db)).find((l) => l.slug === "fact-fiction-satire");
  assert.deepEqual(line.playing, { id: 7, title: "Round one", publishedAt: "2026-12-18T15:00:00Z", count: 1 });
  assert.equal(line.error, undefined);
});

test("an empty game has no playing entry, its page's empty wording and a drafts link", async () => {
  const lines = await publicGamePages(fakeDb([]));
  const quiz = lines.find((l) => l.slug === "daily-news-quiz");
  assert.equal(quiz.playing, null);
  assert.equal(quiz.empty, "No quiz is ready yet");
  assert.equal(quiz.draftsHref, "/admin/games?type=quiz&status=draft");
  assert.equal(lines.find((l) => l.slug === "fact-fiction-satire").empty, "No round is ready yet");
  assert.equal(lines.find((l) => l.slug === "what-happens-next").draftsHref, "/admin/games?type=predict&status=draft");
});

test("an invalid published game is skipped, as the public page skips it", async () => {
  const db = fakeDb([row(1, "satire", { local: true, headlines: [{ headline: "only one", answer: "fact" }] }, "2026-12-18T15:00:00Z")]);
  assert.equal((await publicGamePages(db)).find((l) => l.slug === "fact-fiction-satire").playing, null);
});

test("What Happens Next? shows the newest question and how many the page shows", async () => {
  const db = fakeDb([predict(1, "Older?", "2026-12-01T10:00:00Z"), predict(2, "Newest?", "2026-12-10T10:00:00Z")]);
  const line = (await publicGamePages(db)).find((l) => l.slug === "what-happens-next");
  assert.deepEqual(line.playing, { id: 2, title: "Newest?", publishedAt: "2026-12-10T10:00:00Z", count: 2 });
});

test("a failed read marks its own line only", async () => {
  const good = fakeDb([row(3, "quiz", { local: true, title: "KYC", questions: [q()] }, "2026-12-18T15:00:00Z")]);
  const db = { from(t) { const b = good.from(t); const orig = b.eq; b.eq = (c, v) => (c === "type" && v === "satire" ? fakeDb([], { fail: "boom" }).from(t) : orig(c, v)); return b; } };
  const lines = await publicGamePages(db);
  assert.equal(lines.find((l) => l.slug === "fact-fiction-satire").error, "boom");
  assert.equal(lines.find((l) => l.slug === "know-your-city").playing.id, 3);
});
