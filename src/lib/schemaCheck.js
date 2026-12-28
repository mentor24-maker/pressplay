// Is everything supabase/schema.sql creates really in the live database? (PP-114)
// Pure: it reads the setup file's text and a list of what the live database
// holds, and says what is missing. No database access, so the tests need none.
// The runner, scripts/db_schema_check.mjs, fetches the live names and calls this.
//
// It looks at names only: tables, columns and functions. It does not check
// types, indexes, access rules, triggers or what a function does.

export const MAX_LINE = 300;
const SHOWN = 4; // how many missing things the line names before "and N more"
const WHAT_TO_DO = "Run supabase/schema.sql in Supabase's SQL editor.";
const CONSTRAINT_WORDS = new Set(['primary', 'unique', 'check', 'foreign', 'constraint', 'exclude', 'like']);

// Comments and string contents out, so a "--" or a comma inside a quote, or a
// word inside a function body, is never read as setup. Strings keep their
// quotes but lose their content, which keeps every other character in place.
function blank(sql) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    const two = sql.slice(i, i + 2);
    if (two === '--') {
      while (i < sql.length && sql[i] !== '\n') i++;
    } else if (two === '/*') {
      const end = sql.indexOf('*/', i + 2);
      i = end < 0 ? sql.length : end + 2;
    } else if (c === '$') {
      const tag = /^\$[A-Za-z_][A-Za-z_0-9]*\$|^\$\$/.exec(sql.slice(i));
      if (tag) {
        const end = sql.indexOf(tag[0], i + tag[0].length);
        out += '$$';
        i = end < 0 ? sql.length : end + tag[0].length;
      } else {
        out += c;
        i++;
      }
    } else if (c === '"') {
      // A quoted name is copied through whole: an apostrophe inside it is not a string.
      const end = sql.indexOf('"', i + 1);
      const stop = end < 0 ? sql.length : end + 1;
      out += sql.slice(i, stop);
      i = stop;
    } else if (c === "'") {
      i++;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") i += 2;
        else if (sql[i] === "'") break;
        else i++;
      }
      i++;
      out += "''";
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

const name = (raw) => raw.replace(/^"|"$/g, '').replace(/^public\./i, '').toLowerCase();

// The text between the "(" at `open` and its matching ")", split on the commas
// that sit at the top level.
function topLevelItems(text, open) {
  const items = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) {
        items.push(text.slice(start, i));
        return items;
      }
    } else if (c === ',' && depth === 1) {
      items.push(text.slice(start, i));
      start = i + 1;
    }
  }
  return items; // never closed: the file is cut short, so what we have is what we know
}

/**
 * Reads the setup file. Returns { tables, columns, functions }: tables is a
 * sorted list of names, columns a sorted list of "table.column", functions a
 * sorted list of names. A table's constraints (primary key, unique, check,
 * foreign key) are not columns.
 */
export function parseSchema(sql) {
  const text = blank(String(sql || ''));
  const tables = new Set();
  const columns = new Set();
  const functions = new Set();

  const create = /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?((?:public\.)?"?[A-Za-z_][\w]*"?)\s*\(/gi;
  let m;
  while ((m = create.exec(text))) {
    const table = name(m[1]);
    tables.add(table);
    for (const item of topLevelItems(text, m.index + m[0].length - 1)) {
      const first = /^\s*("?[A-Za-z_][\w]*"?)/.exec(item);
      if (!first) continue;
      if (CONSTRAINT_WORDS.has(first[1].toLowerCase())) continue;
      columns.add(`${table}.${name(first[1])}`);
    }
  }

  const alter = /\balter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?((?:public\.)?"?[A-Za-z_][\w]*"?)\s+([^;]*)/gi;
  const add = /\badd\s+column\s+(?:if\s+not\s+exists\s+)?("?[A-Za-z_][\w]*"?)/gi;
  while ((m = alter.exec(text))) {
    const table = name(m[1]);
    let a;
    add.lastIndex = 0;
    while ((a = add.exec(m[2]))) columns.add(`${table}.${name(a[1])}`);
  }

  const fn = /\bcreate\s+(?:or\s+replace\s+)?function\s+((?:public\.)?"?[A-Za-z_][\w]*"?)\s*\(/gi;
  while ((m = fn.exec(text))) functions.add(name(m[1]));

  return { tables: [...tables].sort(), columns: [...columns].sort(), functions: [...functions].sort() };
}

/**
 * Reads the runner's answer from the live database: one "kind<TAB>name" per
 * line, kind t (table), c (table.column) or f (function). Anything else on a
 * line is ignored. Returns the same shape as parseSchema.
 */
export function parseLive(text) {
  const live = { tables: [], columns: [], functions: [] };
  for (const line of String(text || '').split('\n')) {
    const [kind, value] = line.trim().split('\t');
    if (!value) continue;
    if (kind === 't') live.tables.push(value.toLowerCase());
    else if (kind === 'c') live.columns.push(value.toLowerCase());
    else if (kind === 'f') live.functions.push(value.toLowerCase());
  }
  return live;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Compares. wanted is parseSchema's answer, live is parseLive's. Returns
 * { ok, message }: one plain line either way, under 300 characters.
 */
export function checkSchema(wanted, live) {
  const total = wanted.tables.length + wanted.columns.length + wanted.functions.length;
  if (wanted.tables.length === 0) {
    return { ok: false, message: 'Could not check the live database: found no tables in the setup file to compare with.' };
  }
  if (!live || (live.tables.length === 0 && live.columns.length === 0 && live.functions.length === 0)) {
    return { ok: false, message: 'Could not check the live database: it answered with no tables at all.' };
  }

  const haveTables = new Set(live.tables);
  const haveColumns = new Set(live.columns);
  const haveFunctions = new Set(live.functions);

  const missingTables = wanted.tables.filter((t) => !haveTables.has(t));
  const gone = new Set(missingTables);
  // A missing table is named once, not again for each of its columns.
  const missingColumns = wanted.columns.filter((c) => !gone.has(c.split('.')[0]) && !haveColumns.has(c));
  const missingFunctions = wanted.functions.filter((f) => !haveFunctions.has(f));

  const missing = [...missingTables, ...missingColumns, ...missingFunctions.map((f) => `${f}()`)];
  if (missing.length === 0) {
    return {
      ok: true,
      message: `The live database has every table, column and function name in supabase/schema.sql: ${plural(wanted.tables.length, 'table')}, ${plural(wanted.columns.length, 'column')}, ${plural(wanted.functions.length, 'function')}.`,
    };
  }

  const line = (shown) => {
    const rest = missing.length - shown;
    const names = missing.slice(0, shown).join(', ') + (rest > 0 ? ` and ${rest} more` : '');
    return `The live database is missing ${missing.length} of the ${total} things in supabase/schema.sql: ${names}. ${WHAT_TO_DO}`;
  };
  let shown = Math.min(SHOWN, missing.length);
  while (shown > 0 && line(shown).length > MAX_LINE) shown--;
  return { ok: false, message: line(shown) };
}

// The SQL the runner sends: names only, never a row of player data.
export const LIVE_SQL = `
select 't', table_name::text from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'
union all
select 'c', table_name::text || '.' || column_name::text from information_schema.columns where table_schema = 'public'
union all
select 'f', p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
`;

const UNSAFE = /[\r\n\t]+/g;

/**
 * One plain "Could not check the live database" line for a read that failed.
 * what: { noPassword, noAddress, notInstalled, timedOut, stderr, status }.
 * secrets: strings (password, host, user) that must never appear in the line.
 */
export function couldNotCheck(what, secrets = []) {
  let why;
  if (what.noPassword) why = 'SUPABASE_DB_PASSWORD is not set (it belongs in Doppler, project pressplay).';
  else if (what.noAddress) why = 'the database address is unknown (NEXT_PUBLIC_SUPABASE_URL and SUPABASE_DB_HOST are both unset).';
  else if (what.notInstalled) why = 'psql is not installed (run: brew install libpq).';
  else if (what.timedOut) why = 'the database did not answer in time.';
  else {
    let first = String(what.stderr || '').split('\n').find((l) => l.trim()) || '';
    for (const s of secrets) if (s) first = first.split(s).join('***');
    first = first
      // psql's opening ("psql: error: connection to server at ... failed:") goes; the reason stays.
      .replace(/^psql:\s*(?:error:\s*)?/i, '')
      .replace(/^connection to server (?:at|on socket)\s.*?\bfailed:\s*/i, '')
      // No numeric address, whatever its shape (IPv4, IPv6, bracketed or not).
      .replace(/\(?\b\d{1,3}(?:\.\d{1,3}){3}\b\)?/g, '***')
      .replace(/\(?\b(?:[0-9a-f]{0,4}:){2,}[0-9a-f.]*\)?/gi, '***');
    first = first.replace(UNSAFE, ' ').trim().slice(0, 160);
    why = first ? `psql said: ${first}` : `psql stopped with status ${what.status ?? 'unknown'}.`;
  }
  return `Could not check the live database: ${why}`;
}
