import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isGrim, gameStories, TONE_RULE } from "./gameTone.js";
import { localStories } from "./localQuiz.js";
import { topLocalStory, POLL_SYSTEM } from "./localPoll.js";
import { nationalStories } from "./dailyNewsQuiz.js";
import { storiesToAsk } from "./localPredict.js";

const NOW = Date.parse("2026-12-27T19:00:00Z");
const s = (title, snippet = "", category = "loc") => ({ id: title, guid: title, title, snippet, category, source: "9NEWS Denver", published_at: "2026-12-27T18:00:00Z" });

/** Answers every query with `rows`, honouring limit; the other tables are empty. */
const fakeDb = (rows) => ({
  from: (table) => {
    let out = table === "stories" ? rows : [];
    const b = { limit: (n) => { out = out.slice(0, n); return b; }, then: (ok, bad) => Promise.resolve({ data: out, error: null }).then(ok, bad) };
    for (const m of ["select", "eq", "gte", "lte", "is", "in", "order"]) b[m] = () => b;
    return b;
  },
});

// Real headlines from the week of 27 December 2026.
const GRIM = [
  s("Grand Junction man arrested for Christmas Day murder"),
  s("Body of missing teen found at Denver lake"),
  s("Aurora Police looking for armed robbery and home invasion suspects"),
  s("1 person taken to hospital after stabbing at Alamo Drafthouse Cinema in Westminster"),
  s("Longtime Westminster firefighter dies after battle with cancer"),
  s("Polls close in Serbia's election for new president", "Overshadowed by a factory explosion in which 20 people were killed.", "top"),
  s("Tributes to men killed in Christmas Day house fire", "", "top"),
  s("Scores injured as protesters clash with police", "", "top"),
];
const FINE = [
  s("Denver Public Library to begin lending video games in 2027"),
  s("Recycle your Christmas tree in Denver beginning Monday"),
  s("Arvada considering repeal on some dog licensing requirements"),
  s("Coming Soon: Snipeburger, Tillie’s set February opening date"),
  s("Colorado budget director urges caution on new income tax money"),
  s("Cousins hears boos after late pick costs Vikings shot to clinch playoff berth", "", "spt"),
  s("Is Giannis a good long shot bet for MVP?", "The shooting guard attacked the rim all night and returned from an injured ankle.", "spt"),
];

test("deaths, violent crime and tragedies are grim, in the headline or the snippet; ordinary and sports stories are not", () => {
  for (const x of GRIM) assert.equal(isGrim(x), true, x.title);
  for (const x of FINE) assert.equal(isGrim(x), false, x.title);
  assert.equal(isGrim(s("Star quarterback dies at 30", "", "spt")), true, "a death is grim in sports too");
  assert.equal(isGrim(undefined), false);
});

test("gameStories keeps the order and stops at the limit", () => {
  assert.deepEqual(gameStories([GRIM[0], FINE[1], GRIM[1], FINE[0], FINE[2]], 2), [FINE[1], FINE[0]]);
  assert.deepEqual(gameStories(null), []);
});

test("no drafter is given a grim story, even when they fill the top of the list", async () => {
  const many = Array.from({ length: 20 }, (_, i) => s(`Man killed in shooting ${i}`));
  const local = FINE.filter((x) => x.category === "loc");
  assert.deepEqual(await localStories(fakeDb([...many, ...local]), NOW), local);
  assert.equal((await topLocalStory(fakeDb([...many, ...local]), NOW)).title, local[0].title, "the poll takes the top suitable story");
  assert.equal(await topLocalStory(fakeDb(many), NOW), null, "with none suitable, there is no story to ask about");
  const top = [s("Astronauts complete six-hour spacewalk to fix faulty pump on ISS", "", "top")];
  assert.deepEqual(await nationalStories(fakeDb([...GRIM, ...top]), NOW), top);
  assert.deepEqual((await storiesToAsk(fakeDb([...many, ...local]), NOW, { newsroomId: 1 })).stories.map((x) => x.title), local.map((x) => x.title));
});

test("every drafter's instructions carry the tone rule", () => {
  for (const f of ["dailyNewsQuiz", "localQuiz", "localPoll", "localHeadline", "localNeighborhood", "localPredict", "localSatire"]) {
    const src = readFileSync(new URL(`./${f}.js`, import.meta.url), "utf8");
    assert.ok(/SYSTEM = `[^`]*\$\{TONE_RULE\}[^`]*`/.test(src.replace(/\$\{NEUTRALITY_RULES[^\n]*/, "")), f);
  }
  assert.ok(POLL_SYSTEM.includes(TONE_RULE));
});
