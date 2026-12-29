// Is everything supabase/schema.sql creates really in the live database? (PP-114)
// Pure: it reads the setup file's text and a list of what the live database
// holds, and says what is missing. No database access, so the tests need none.
// The runner, scripts/db_schema_check.mjs, fetches the live names and calls this.
//
// Names: tables, columns and functions. Version mark (PP-124): a short code
// worked out from the whole file, saved in the live database by the file's very
// last statement (table schema_mark). A change that adds no name (an access
// rule, what a function does, a word inside quotes) still changes the code, so
// it is noticed. It cannot see a change made by hand in Supabase without the file.
import { createHash } from 'node:crypto';

export const MAX_LINE = 300;
const SHOWN = 4; // how many missing things the line names before "and N more"
const MARK_LINE = /^insert\s+into\s+schema_mark\b.*$/im;
const MARK_LINES = /^insert\s+into\s+schema_mark\b.*$/gim;
const MARK_CODE = /^insert\s+into\s+schema_mark\b.*?'([0-9a-f]{32})'/im;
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

// The file as the code sees it: the mark line out, comments out, blank space
// outside quotes and function bodies dropped (one space stays between two words). Quotes and function
// bodies are kept exactly, because a changed word there is a real change.
function forMark(sql) {
  const text = String(sql || '').replace(/\r\n?/g, '\n').replace(MARK_LINES, '');
  let out = '';
  let i = 0;
  let space = false;
  const put = (chunk) => {
    // Space only separates two words; next to a symbol or a quote it is nothing.
    if (space && /\w$/.test(out) && /^\w/.test(chunk)) out += ' ';
    space = false;
    out += chunk;
  };
  while (i < text.length) {
    const c = text[i];
    const two = text.slice(i, i + 2);
    if (two === '--') {
      while (i < text.length && text[i] !== '\n') i++;
      space = true;
    } else if (two === '/*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 2;
      space = true;
    } else if (c === '$') {
      const tag = /^\$[A-Za-z_][A-Za-z_0-9]*\$|^\$\$/.exec(text.slice(i));
      if (tag) {
        const end = text.indexOf(tag[0], i + tag[0].length);
        const stop = end < 0 ? text.length : end + tag[0].length;
        put(text.slice(i, stop));
        i = stop;
      } else {
        put(c);
        i++;
      }
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length) {
        if (text[j] === c && text[j + 1] === c) j += 2;
        else if (text[j] === c) break;
        else j++;
      }
      put(text.slice(i, j + 1));
      i = j + 1;
    } else if (/\s/.test(c)) {
      space = true;
      i++;
    } else {
      put(c);
      i++;
    }
  }
  return out;
}

/** The version code of a setup file: 32 hex characters, or '' for an empty file. */
export function computeMark(sql) {
  const body = forMark(sql);
  return body ? createHash('sha256').update(body).digest('hex').slice(0, 32) : '';
}

/** The code the file says it has (its schema_mark line), or '' when there is none. */
export function savedMark(sql) {
  const m = MARK_CODE.exec(String(sql || '').replace(/\r\n?/g, '\n'));
  return m ? m[1] : '';
}

/** The file with its mark line rewritten to match its contents. */
export function withFreshMark(sql) {
  const text = String(sql || '').replace(/\r\n?/g, '\n');
  const code = computeMark(text);
  const line = markLine(code);
  return `${text.replace(MARK_LINES, '').replace(/\n*$/, '\n')}${line}\n`;
}

/** The statement the file ends with. */
export const markLine = (code) =>
  `insert into schema_mark (id, code, saved_at) values (true, '${code}', now()) on conflict (id) do update set code = excluded.code, saved_at = now();`;

/**
 * Is the mark the last statement, and is it fresh? Returns '' when all is well,
 * else one plain sentence saying what to do.
 */
export function markProblem(sql) {
  const text = String(sql || '');
  if (!savedMark(text)) return 'supabase/schema.sql has no version mark line. Run: node scripts/db_schema_mark.mjs';
  if ((text.replace(/\r\n?/g, '\n').match(MARK_LINES) || []).length > 1) {
    return 'supabase/schema.sql has more than one version mark line. Run: node scripts/db_schema_mark.mjs';
  }
  const statements = blank(text).split(';').map((x) => x.trim()).filter(Boolean);
  if (!/^insert\s+into\s+schema_mark\b/i.test(statements[statements.length - 1] || '')) {
    return 'The version mark must be the last statement in supabase/schema.sql. Run: node scripts/db_schema_mark.mjs';
  }
  if (savedMark(text) !== computeMark(text)) {
    return 'supabase/schema.sql was edited and its version mark was not refreshed. Run: node scripts/db_schema_mark.mjs';
  }
  return '';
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
 * line, kind t (table), c (table.column), f (function) or m (the version code). Anything else on a
 * line is ignored. Returns the same shape as parseSchema.
 */
export function parseLive(text) {
  const live = { tables: [], columns: [], functions: [], mark: '' };
  for (const line of String(text || '').split('\n')) {
    const [kind, value] = line.trim().split('\t');
    if (!value) continue;
    if (kind === 't') live.tables.push(value.toLowerCase());
    else if (kind === 'c') live.columns.push(value.toLowerCase());
    else if (kind === 'f') live.functions.push(value.toLowerCase());
    else if (kind === 'm') live.mark = value.trim().toLowerCase();
  }
  return live;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Compares. wanted is parseSchema's answer, live is parseLive's. Returns
 * { ok, message }: one plain line either way, under 300 characters. sql, when
 * given, is the setup file's text: the version codes are compared after the names.
 */
export function checkSchema(wanted, live, sql) {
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
    let matches = '';
    if (sql !== undefined) {
      const want = savedMark(sql);
      if (!want || want !== computeMark(sql)) {
        return { ok: false, message: 'Could not check the live database: the version mark in supabase/schema.sql is missing or out of date. Run: node scripts/db_schema_mark.mjs' };
      }
      if (!live.mark) {
        return { ok: false, message: `The live database has no version mark yet, so it is not known to match supabase/schema.sql. ${WHAT_TO_DO}` };
      }
      if (live.mark !== want) {
        return { ok: false, message: `The live database was set up from a different version of supabase/schema.sql. ${WHAT_TO_DO}` };
      }
      matches = ' Its version matches.';
    }
    return {
      ok: true,
      message: `The live database has every table, column and function name in supabase/schema.sql: ${plural(wanted.tables.length, 'table')}, ${plural(wanted.columns.length, 'column')}, ${plural(wanted.functions.length, 'function')}.${matches}`,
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
union all
select 'm', case when to_regclass('public.schema_mark') is not null
  then (xpath('/table/row/code/text()', query_to_xml('select code from public.schema_mark limit 1', false, false, '')))[1]::text end
  where to_regclass('public.schema_mark') is not null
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
