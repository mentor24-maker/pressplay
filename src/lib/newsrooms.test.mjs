// Newsrooms (PP-113, PP-126): a table, one first newsroom, and a newsroom_id
// on staff, games, feedback and lessons. The database half is supabase/schema.sql;
// src/lib/newsrooms.js is how the app names the newsroom.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSchema } from "./schemaCheck.js";
import { FIRST_NEWSROOM, needNewsroom, newsroomFor, spendKey, newsroomFromArgs } from "./newsrooms.js";

const sql = readFileSync(new URL("../../supabase/schema.sql", import.meta.url), "utf8");
const TABLES = ["staff", "games", "game_feedback", "game_lessons"];

test("the newsrooms table is private and holds the first newsroom as id 1", () => {
  assert.match(sql, /create table if not exists newsrooms \(/);
  assert.match(sql, /alter table newsrooms enable row level security;\s*revoke all on newsrooms from anon, authenticated;/);
  assert.match(sql, /insert into newsrooms \(id, name\) values \(1, 'First newsroom'\) on conflict \(id\) do nothing;/);
});

for (const t of TABLES) {
  test(`${t} belongs to a newsroom, and what was already saved moves into newsroom 1`, () => {
    assert.match(sql, new RegExp(`alter table ${t} add column if not exists newsroom_id bigint references newsrooms\\(id\\) on delete restrict;`));
    assert.match(sql, new RegExp(`update ${t} set newsroom_id = 1 where newsroom_id is null;`));
    assert.match(sql, new RegExp(`alter table ${t} alter column newsroom_id set default 1;`));
    assert.match(sql, new RegExp(`alter table ${t} alter column newsroom_id set not null;`));
    assert.match(sql, new RegExp(`create index if not exists ${t}_newsroom_idx on ${t} \\(newsroom_id\\);`));
  });
}

test("each step runs after what it needs: the newsroom, its column, then the move and the lock", () => {
  const at = (re) => sql.search(re);
  assert.ok(at(/create table if not exists newsrooms/) < at(/insert into newsrooms/));
  for (const t of TABLES) {
    assert.ok(at(new RegExp(`create table if not exists ${t} \\(`)) < at(new RegExp(`alter table ${t} add column if not exists newsroom_id`)), `${t} is created first`);
    assert.ok(at(/insert into newsrooms/) < at(new RegExp(`alter table ${t} add column if not exists newsroom_id`)), `newsroom 1 exists before ${t} points at it`);
    assert.ok(at(new RegExp(`alter table ${t} add column if not exists newsroom_id`)) < at(new RegExp(`update ${t} set newsroom_id = 1`)));
    assert.ok(at(new RegExp(`update ${t} set newsroom_id = 1`)) < at(new RegExp(`alter table ${t} alter column newsroom_id set not null`)));
  }
});

test("the schema checker sees the new table and columns", () => {
  const wanted = parseSchema(sql);
  assert.ok(JSON.stringify(wanted).includes("newsrooms"));
  assert.ok(JSON.stringify(wanted).includes("newsroom_id"));
});

test("the app names the newsroom wherever it reads or saves feedback and lessons (PP-126)", () => {
  // Every query on these two tables, in the two modules that own them, must name its newsroom in the same statement.
  // The saves build their row first, so they are proved by the behaviour test in gameTraining.test.mjs
  // ("every rating, edit and lesson saved names its newsroom"), which fails when a saved row carries none.
  for (const file of ["gameFeedback.js", "gameLessons.js"]) {
    const src = readFileSync(new URL(file, import.meta.url), "utf8");
    const queries = [...src.matchAll(/\.from\("(game_feedback|game_lessons)"\)[^;]*;/g)].map((m) => m[0]);
    assert.ok(queries.length >= 5, `${file} has its queries`);
    for (const q of queries) {
      if (/\.(insert|upsert)\(/.test(q)) continue;
      assert.match(q, /newsroom/, `${file}: ${q.slice(0, 120)}`);
    }
  }
});

test("a call that leaves the newsroom out fails, and only a staff row with no newsroom is read as the first newsroom", () => {
  assert.throws(() => needNewsroom(undefined), /no newsroom was named/);
  assert.throws(() => needNewsroom(0), /no newsroom was named/);
  assert.throws(() => needNewsroom("1"), /no newsroom was named/);
  assert.equal(needNewsroom(2), 2);
  // An admin through STAFF_ADMIN_EMAILS has no staff row: the first newsroom. A row names its own.
  assert.equal(newsroomFor(null), FIRST_NEWSROOM);
  assert.equal(newsroomFor({ role: "editor", newsroom_id: 3 }), 3);
  // A row that cannot say is an error, not the first newsroom.
  assert.throws(() => newsroomFor({ role: "admin" }), /does not name a newsroom/);
  assert.throws(() => newsroomFor({ role: "admin", newsroom_id: null }), /does not name a newsroom/);
});

test("the first newsroom's update history keeps its old key; any other newsroom's has its number in front", () => {
  assert.equal(spendKey(FIRST_NEWSROOM, "local-quiz"), "local-quiz");
  assert.equal(spendKey(2, "local-quiz"), "2:local-quiz");
  assert.throws(() => spendKey(undefined, "local-quiz"), /no newsroom/);
});

test("drafter_runs names its newsroom: old records move to the first, and the live code keeps recording (PP-137)", () => {
  assert.match(sql, /alter table drafter_runs add column if not exists newsroom_id bigint references newsrooms\(id\) on delete restrict;/);
  assert.match(sql, /update drafter_runs set newsroom_id = 1 where newsroom_id is null;/);
  assert.match(sql, /alter table drafter_runs alter column newsroom_id set default 1;/);
  assert.match(sql, /alter table drafter_runs alter column newsroom_id set not null;/);
  assert.match(sql, /create index if not exists drafter_runs_newsroom_ran_at_idx on drafter_runs \(newsroom_id, ran_at\);/);
  assert.ok(sql.indexOf("create table if not exists newsrooms (") < sql.indexOf("alter table drafter_runs add column if not exists newsroom_id"));
});

test("the drafting scripts take --newsroom, and use the first newsroom when it is left out (PP-137)", () => {
  assert.equal(newsroomFromArgs(["node", "x.mjs"]), FIRST_NEWSROOM);
  assert.equal(newsroomFromArgs(["node", "x.mjs", "--dry", "--newsroom", "2"]), 2);
  assert.equal(newsroomFromArgs(["node", "x.mjs", "--newsroom=3"]), 3);
  for (const bad of [["--newsroom"], ["--newsroom", "abc"], ["--newsroom", "0"], ["--newsroom", "-1"], ["--newsroom="], ["--newsroom", "1.5"]]) {
    assert.throws(() => newsroomFromArgs(["node", "x.mjs", ...bad]), /needs a newsroom number/, bad.join(" "));
  }
});

test("every drafter, script and staff action names its newsroom; none falls back to the first one (PP-137)", () => {
  const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  const drafters = ["localQuiz", "localPoll", "localSatire", "localHeadline", "localNeighborhood", "localPredict", "dailyNewsQuiz"];
  for (const d of drafters) {
    const src = read(`src/lib/${d}.js`);
    assert.doesNotMatch(src, /FIRST_NEWSROOM/, `${d} must not fall back to the first newsroom`);
    const inserts = [...src.matchAll(/const row = \{[^\n]*\};/g)].map((m) => m[0]);
    assert.ok(inserts.length >= 1, `${d} saves a row`);
    for (const row of inserts) assert.match(row, /newsroom_id: newsroomId/, `${d}: the saved game must name its newsroom`);
    assert.match(src, /from\("games"\)\s*\.insert\(\[row\]\)|from\("games"\)\.insert\(\[row\]\)/, `${d} saves through that row`);
  }
  for (const s of ["local-quiz", "local-predict", "local-poll", "local-satire", "local-headline", "local-neighborhood", "daily-news-quiz"]) {
    const src = read(`scripts/${s}.mjs`);
    assert.match(src, /newsroomFromArgs\(process\.argv\)/, `${s} reads --newsroom`);
    assert.match(src, /newsroomId/, `${s} passes it on`);
    assert.doesNotMatch(src, /FIRST_NEWSROOM/);
  }
  const actions = read("src/app/admin/games/actions.js");
  assert.doesNotMatch(actions, /FIRST_NEWSROOM/, "Draft Now drafts for the signed-in person's newsroom");
});
