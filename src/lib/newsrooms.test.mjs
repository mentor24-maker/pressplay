// Newsrooms groundwork (PP-113): a table, one first newsroom, and a newsroom_id
// on staff, games, feedback and lessons. The database half is supabase/schema.sql.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSchema } from "./schemaCheck.js";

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

test("nothing in the app reads newsroom_id yet, so nothing visible changes", () => {
  const hits = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, e.name);
      if (e.isDirectory()) walk(path);
      else if (/\.(js|jsx|mjs)$/.test(e.name) && !e.name.endsWith(".test.mjs") && readFileSync(path, "utf8").includes("newsroom_id")) hits.push(path);
    }
  };
  walk(fileURLToPath(new URL("..", import.meta.url)));
  assert.deepEqual(hits, []);
});
