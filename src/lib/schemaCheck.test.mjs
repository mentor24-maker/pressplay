import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_LINE, checkSchema, couldNotCheck, parseLive, parseSchema } from './schemaCheck.js';

const SQL = `
-- create table if not exists commented_out (id int);
create table if not exists alpha (
  id bigint generated always as identity primary key,
  name text not null check (name in ('a,b','c)')),
  owner uuid references auth.users(id), -- trailing note
  unique (name, owner),
  constraint alpha_pk2 check (id > 0),
  foreign key (owner) references auth.users(id)
);
alter table alpha add column if not exists extra text;
create table if not exists beta (id int primary key);
create or replace function do_it(p int) returns int language plpgsql as $$
begin
  -- create table if not exists inside_body (x int);
  return p;
end;
$$;
`;
const WANTED = parseSchema(SQL);
const liveOf = (w) => ({ tables: [...w.tables], columns: [...w.columns], functions: [...w.functions] });

test('reads tables, columns (create and alter) and functions, not constraints or comments', () => {
  assert.deepEqual(WANTED.tables, ['alpha', 'beta']);
  assert.deepEqual(WANTED.columns, ['alpha.extra', 'alpha.id', 'alpha.name', 'alpha.owner', 'beta.id']);
  assert.deepEqual(WANTED.functions, ['do_it']);
});

test('everything present: ok, with the counts', () => {
  const r = checkSchema(WANTED, liveOf(WANTED));
  assert.equal(r.ok, true);
  assert.match(r.message, /2 tables, 5 columns, 1 function\./);
});

test('a missing table is named once, not once per column', () => {
  const live = liveOf(WANTED);
  live.tables = ['beta'];
  live.columns = ['beta.id'];
  const r = checkSchema(WANTED, live);
  assert.equal(r.ok, false);
  assert.match(r.message, /missing 1 of the 8 things .*: alpha\./);
  assert.match(r.message, /Run supabase\/schema\.sql in Supabase's SQL editor\./);
  assert.doesNotMatch(r.message, /alpha\.id/);
});

test('a missing column from a create table', () => {
  const live = liveOf(WANTED);
  live.columns = live.columns.filter((c) => c !== 'alpha.owner');
  assert.match(checkSchema(WANTED, live).message, /: alpha\.owner\./);
});

test('a missing column from an alter table', () => {
  const live = liveOf(WANTED);
  live.columns = live.columns.filter((c) => c !== 'alpha.extra');
  assert.match(checkSchema(WANTED, live).message, /: alpha\.extra\./);
});

test('a missing function', () => {
  const live = liveOf(WANTED);
  live.functions = [];
  const r = checkSchema(WANTED, live);
  assert.equal(r.ok, false);
  assert.match(r.message, /: do_it\(\)\./);
});

test('many missing at once: tables first, "and N more", under 300 characters', () => {
  const big = {
    tables: Array.from({ length: 12 }, (_, i) => `a_rather_long_table_name_number_${i}`),
    columns: Array.from({ length: 30 }, (_, i) => `existing.some_long_column_name_${i}`),
    functions: ['a_function_name'],
  };
  const live = { tables: ['existing'], columns: [], functions: [] };
  big.tables.push('existing');
  const r = checkSchema(big, live);
  assert.equal(r.ok, false);
  assert.ok(r.message.length < MAX_LINE, `${r.message.length} characters`);
  assert.match(r.message, /a_rather_long_table_name_number_0/);
  assert.match(r.message, / and \d+ more\./);
  assert.ok(r.message.indexOf('table_name_number_0') < r.message.indexOf(' and '));
});

test('an empty live answer is "could not check", never ok', () => {
  for (const live of [parseLive(''), parseLive(undefined), parseLive('garbage line\n\n'), null]) {
    const r = checkSchema(WANTED, live);
    assert.equal(r.ok, false);
    assert.match(r.message, /^Could not check the live database/);
  }
});

test('a setup file with no tables is "could not check"', () => {
  const r = checkSchema(parseSchema('-- nothing here\nselect 1;'), liveOf(WANTED));
  assert.equal(r.ok, false);
  assert.match(r.message, /^Could not check the live database/);
});

test('parseLive reads kind<TAB>name lines', () => {
  const live = parseLive('t\tAlpha\nc\talpha.id\nf\tdo_it\nx\tignored\n');
  assert.deepEqual(live, { tables: ['alpha'], columns: ['alpha.id'], functions: ['do_it'] });
});

test('the real supabase/schema.sql: finds the points tables, a column and a function', () => {
  const real = parseSchema(readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8'));
  assert.ok(real.tables.includes('point_events'));
  assert.ok(real.columns.includes('profiles.leaderboard_hidden'));
  assert.ok(real.functions.includes('add_point_events'));
  assert.ok(real.columns.includes('point_events.award_key'));
  for (const c of real.columns) {
    const col = c.split('.')[1];
    assert.ok(!['primary', 'unique', 'check', 'foreign', 'constraint'].includes(col), c);
  }
  assert.ok(!real.columns.includes('plays.unique'));
  assert.ok(!real.columns.includes('player_badges.primary'));
});

test('with the five PP-106 tables left out live, the line names them and says what to run', () => {
  const real = parseSchema(readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8'));
  const five = ['point_events', 'game_rules', 'game_levels', 'game_badges', 'player_badges'];
  for (const t of five) assert.ok(real.tables.includes(t), t);
  const live = {
    tables: real.tables.filter((t) => !five.includes(t)),
    columns: real.columns.filter((c) => !five.includes(c.split('.')[0])),
    functions: real.functions,
  };
  const r = checkSchema(real, live);
  assert.equal(r.ok, false);
  assert.ok(r.message.length < MAX_LINE);
  assert.ok(five.some((t) => r.message.includes(t)));
  assert.match(r.message, /Run supabase\/schema\.sql in Supabase's SQL editor\./);
});

test('every way the read can fail starts with "Could not check the live database"', () => {
  const cases = [{ noPassword: true }, { noAddress: true }, { notInstalled: true }, { timedOut: true }, { stderr: 'psql: error: connection refused', status: 2 }, { status: 1 }];
  for (const c of cases) assert.match(couldNotCheck(c), /^Could not check the live database: /);
});

test('the password, address and user never appear in a failure line', () => {
  const line = couldNotCheck(
    { stderr: 'psql: error: connection to server at "db.abc.supabase.co", user "postgres" password s3cret failed\nmore' },
    ['s3cret', 'db.abc.supabase.co', 'postgres'],
  );
  for (const s of ['s3cret', 'db.abc.supabase.co', 'postgres']) assert.ok(!line.includes(s), s);
  assert.ok(!line.includes('\n'));
});

test('psql\'s real wording: the numeric address is hidden and the reason is kept', () => {
  const v6 = 'psql: error: connection to server at "db.example.co" (2600:1f18:2e13:9d00:1234:abcd:ef01:2345), port 5432 failed: FATAL:  password authentication failed for user "x"';
  const line = couldNotCheck({ stderr: v6, status: 2 }, ['db.example.co']);
  assert.doesNotMatch(line, /2600|1f18|db\.example/);
  assert.match(line, /password authentication failed/);
  const v4 = 'psql: error: connection to server at "h" (10.20.30.40), port 5432 failed: Connection refused';
  const l4 = couldNotCheck({ stderr: v4, status: 2 }, ['h']);
  assert.doesNotMatch(l4, /10\.20/);
  assert.match(l4, /Connection refused/);
});

test('every "add column" in one alter table statement is read', () => {
  const p = parseSchema('alter table a add column if not exists b int, add column if not exists c int;');
  assert.deepEqual(p.columns, ['a.b', 'a.c']);
});

test('an apostrophe inside a quoted policy name does not hide the next table', () => {
  const p = parseSchema('create policy "staff\'s own" on a for select using (true);\ncreate table if not exists later (id int);');
  assert.deepEqual(p.tables, ['later']);
});

test('a function body tagged with a digit is not read as setup', () => {
  const p = parseSchema('create or replace function f() returns int as $f1$ create table inner_t (x int); $f1$ language sql;');
  assert.deepEqual(p.tables, []);
  assert.deepEqual(p.functions, ['f']);
});
