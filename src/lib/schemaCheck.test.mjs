import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_LINE, checkSchema, computeMark, couldNotCheck, markProblem, parseLive, parseSchema, savedMark, withFreshMark } from './schemaCheck.js';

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
  assert.deepEqual(live, { tables: ['alpha'], columns: ['alpha.id'], functions: ['do_it'], mark: '' });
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

// ---- The version mark (PP-124) ----

const REAL_SQL = readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8');
const BEFORE = `create table if not exists t (id int primary key);
alter table t enable row level security;
create policy "t read" on t for select using (true);
create or replace function f(p int) returns int language plpgsql as $$
begin
  return p + 1;
end;
$$;
insert into t (id) values (1) on conflict do nothing;
`;
const stamped = (sql) => withFreshMark(sql);
const live = (sql, mark) => ({ ...liveOf(parseSchema(sql)), mark });

test('PP-124: the file in the repository has a fresh mark and ends with it', () => {
  assert.equal(markProblem(REAL_SQL), '', 'run: node scripts/db_schema_mark.mjs');
  assert.match(REAL_SQL.trimEnd().split('\n').pop(), /^insert into schema_mark /);
});

test('PP-124: schema_mark is private: row level security on, everything revoked, no policy', () => {
  assert.match(REAL_SQL, /^create table if not exists schema_mark \(/m);
  assert.match(REAL_SQL, /^alter table schema_mark enable row level security;/m);
  assert.match(REAL_SQL, /^revoke all on schema_mark from anon, authenticated;/m);
  assert.doesNotMatch(REAL_SQL, /create policy[^;]*\bon schema_mark\b/i);
  assert.doesNotMatch(REAL_SQL, /grant [^;]*\bon schema_mark\b/i);
});

test('PP-124: an access-rule-only change (the PP-105 kind) changes the code and fails the check', () => {
  const a = stamped(BEFORE);
  const b = stamped(BEFORE.replace('using (true)', 'using (auth.uid() is not null)'));
  assert.deepEqual(parseSchema(a), parseSchema(b));
  assert.notEqual(savedMark(a), savedMark(b));
  const r = checkSchema(parseSchema(b), live(b, savedMark(a)), b);
  assert.equal(r.ok, false);
  assert.match(r.message, /different version of supabase\/schema\.sql\. Run supabase\/schema\.sql in Supabase's SQL editor\./);
  assert.ok(r.message.length < MAX_LINE);
});

test('PP-124: a changed function body changes the code', () => {
  const a = stamped(BEFORE);
  const b = stamped(BEFORE.replace('p + 1', 'p + 2'));
  assert.notEqual(savedMark(a), savedMark(b));
  assert.equal(checkSchema(parseSchema(b), live(b, savedMark(a)), b).ok, false);
});

test('PP-124: a changed word inside quotes changes the code', () => {
  const q1 = stamped("insert into t (id, note) values (1, 'one');\n");
  const q2 = stamped("insert into t (id, note) values (1, 'two');\n");
  assert.notEqual(savedMark(q1), savedMark(q2));
  const a = stamped(BEFORE);
  assert.notEqual(savedMark(a), savedMark(stamped(BEFORE.replace('"t read"', '"t look"'))));
});

test('PP-124: a comment or blank space outside quotes and function bodies does not change the code', () => {
  const a = computeMark(BEFORE);
  const edited = BEFORE
    .replace('alter table', '-- a brand new comment\n/* and a block one */\nalter   table')
    .replace('create table if not exists t (', 'create table if not exists t   (\n\n')
    + '\n\n\n';
  assert.equal(computeMark(edited), a);
  // ...but a space inside a function body or a string is a change.
  assert.notEqual(computeMark(BEFORE.replace('return p + 1;', 'return  p + 1;')), a);
  assert.notEqual(computeMark(BEFORE.replace('"t read"', '"t  read"')), a);
});

test('PP-124: the mark line itself does not count toward the code', () => {
  const a = stamped(BEFORE);
  assert.equal(computeMark(a), savedMark(a));
  assert.equal(withFreshMark(a), a);
});

test('PP-124: an edited file with a stale mark is a problem naming the command', () => {
  const a = stamped(BEFORE);
  assert.match(markProblem(a.replace('p + 1', 'p + 9')), /Run: node scripts\/db_schema_mark\.mjs/);
  assert.equal(markProblem(a), '');
  assert.match(markProblem(BEFORE), /no version mark/);
});

test('PP-124: the mark must be the last statement', () => {
  assert.match(markProblem(stamped(BEFORE) + 'select 1;\n'), /last statement/);
  assert.equal(markProblem(stamped(BEFORE) + '-- the end\n'), '');
});

test('PP-124: same names and same code: ok, and the line says the version matches', () => {
  const a = stamped(BEFORE);
  const r = checkSchema(parseSchema(a), live(a, savedMark(a)), a);
  assert.equal(r.ok, true);
  assert.match(r.message, /Its version matches\.$/);
});

test('PP-124: no mark live (no table, an empty table) fails with a plain line, never all is well', () => {
  const a = stamped(BEFORE);
  for (const mark of ['', undefined]) {
    const r = checkSchema(parseSchema(a), live(a, mark), a);
    assert.equal(r.ok, false);
    assert.match(r.message, /no version mark yet/);
    assert.match(r.message, /Run supabase\/schema\.sql in Supabase's SQL editor\./);
    assert.ok(r.message.length < MAX_LINE);
  }
  assert.equal(parseLive('t\tt\nc\tt.id\n').mark, '');
  assert.equal(parseLive('t\tt\nm\tABCDEF\n').mark, 'abcdef');
});

test('PP-124: a setup file with no mark is "could not check"', () => {
  const r = checkSchema(parseSchema(BEFORE), live(BEFORE, 'abc'), BEFORE);
  assert.equal(r.ok, false);
  assert.match(r.message, /^Could not check the live database/);
  assert.match(r.message, /db_schema_mark/);
});

test('PP-124: missing names are still reported before the version', () => {
  const a = stamped(BEFORE);
  const l = live(a, '');
  l.tables = [];
  l.columns = [];
  l.functions = ['x'];
  assert.match(checkSchema(parseSchema(a), l, a).message, /is missing \d+ of the \d+ things/);
});

test('PP-124: the live query reads the mark safely when the table does not exist yet', async () => {
  const { LIVE_SQL } = await import('./schemaCheck.js');
  assert.match(LIVE_SQL, /to_regclass\('public\.schema_mark'\)/);
});

test('PP-124: the sample file shows the new alarm and is itself fresh', () => {
  const sample = readFileSync(new URL('../../scripts/sample/schema-old-mark.txt', import.meta.url), 'utf8');
  assert.equal(markProblem(sample), '');
  const real = parseSchema(REAL_SQL);
  const w = parseSchema(sample);
  for (const t of w.tables) assert.ok(real.tables.includes(t), t);
  for (const c of w.columns) assert.ok(real.columns.includes(c), c);
  assert.notEqual(savedMark(sample), savedMark(REAL_SQL));
});

test('PP-124: SQL added below the mark is fixed by one refresh, leaving one mark line at the end', () => {
  const fixed = withFreshMark(stamped(BEFORE) + 'create table if not exists extra (id int);\n');
  assert.equal(markProblem(fixed), '');
  assert.equal(fixed.match(/^insert\s+into\s+schema_mark\b/gim).length, 1);
  assert.equal(withFreshMark(fixed), fixed);
});

test('PP-124: two mark lines are a problem, and one refresh leaves exactly one', () => {
  const a = stamped(BEFORE);
  const line = a.trim().split('\n').pop();
  const two = `${a}${line.replace(/'[0-9a-f]{32}'/, "'" + '0'.repeat(32) + "'")}\n`;
  assert.match(markProblem(two), /more than one version mark line.*Run: node scripts\/db_schema_mark\.mjs/);
  const fixed = withFreshMark(two);
  assert.equal(markProblem(fixed), '');
  assert.equal(fixed.match(/^insert\s+into\s+schema_mark\b/gim).length, 1);
});
