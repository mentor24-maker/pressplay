// The daily restore check's judging, kept apart from the Postgres work so it
// can be tested with made-up data (PP-121). Nothing here reads a file or runs
// a program, and nothing here ever returns a row's contents: only names and
// counts.

/** The table names a copy must hold: every `public` table, and `auth.users`. */
export function isWatched(name) {
  return name.startsWith('public.') || name === 'auth.users';
}

function cleanName(raw) {
  return raw.replace(/"/g, '');
}

/**
 * Counts what a `pg_dump` copy says it holds, one line at a time, so a large
 * copy never has to sit in memory. Feed every line to `line()`, then read
 * `result()`.
 *
 * `COPY schema.table (columns) FROM stdin;` opens a table's rows, one per line,
 * and a line holding only `\.` closes it. A table created but with no COPY
 * block counts as zero rows.
 */
export function createCopyCounter() {
  const created = new Set();
  const rows = new Map();
  let open = null;
  let complete = false;
  return {
    line(text) {
      if (open) {
        if (text === '\\.') {
          open = null;
        } else {
          rows.set(open, rows.get(open) + 1);
        }
        return;
      }
      let m = /^CREATE TABLE ((?:[A-Za-z0-9_]+|"[^"]+")\.(?:[A-Za-z0-9_]+|"[^"]+")) \(/.exec(text);
      if (m) {
        created.add(cleanName(m[1]));
        return;
      }
      m = /^COPY ((?:[A-Za-z0-9_]+|"[^"]+")\.(?:[A-Za-z0-9_]+|"[^"]+"))(?: \(.*\))? FROM stdin;$/.exec(text);
      if (m) {
        open = cleanName(m[1]);
        if (!rows.has(open)) rows.set(open, 0);
        return;
      }
      if (/^-- PostgreSQL database dump complete/.test(text)) complete = true;
    },
    result() {
      const expected = {};
      for (const name of new Set([...created, ...rows.keys()])) {
        if (isWatched(name)) expected[name] = rows.get(name) || 0;
      }
      // A COPY block still open at the end, or no closing line, is a cut-off copy.
      return { expected, cutOff: open !== null || !complete };
    },
  };
}

/** Counts the rows of a whole copy held as text (tests, small files). */
export function countCopyRows(text) {
  const counter = createCopyCounter();
  for (const l of text.split('\n')) counter.line(l);
  return counter.result();
}

/**
 * Compares what the copy says it holds with what the loaded database counted.
 * `actual` has a name only for a table that exists after the load.
 * Returns { ok, tables, rows, problems } where each problem names a table.
 */
export function compareCounts(expected, actual) {
  const names = Object.keys(expected).sort();
  const problems = [];
  let rows = 0;
  for (const name of names) {
    if (!Object.hasOwn(actual, name)) {
      problems.push(`${name} is absent`);
    } else if (actual[name] !== expected[name]) {
      problems.push(`${name} has ${actual[name]} rows, the copy has ${expected[name]}`);
    } else {
      rows += actual[name];
    }
  }
  if (!Object.hasOwn(expected, 'auth.users')) problems.push('auth.users is not in the copy');
  if (!names.some((n) => n.startsWith('public.'))) problems.push('the copy holds no public tables');
  return { ok: problems.length === 0, tables: names.length, rows, problems };
}

/** The one line the check prints. */
export function resultLine(file, result) {
  if (result.ok) {
    const t = result.tables === 1 ? 'table' : 'tables';
    const r = result.rows === 1 ? 'row' : 'rows';
    return `Database restore ok: ${file}, ${result.tables} ${t}, ${result.rows} ${r}`;
  }
  const shown = result.problems.slice(0, 5).join('; ');
  const more = result.problems.length > 5 ? `; and ${result.problems.length - 5} more` : '';
  return `Database restore FAILED: ${file}: ${shown}${more}`;
}

/** A failure at a named step, as the one line. */
export function failureLine(reason) {
  return `Database restore FAILED: ${String(reason).replace(/\s+/g, ' ').trim()}`;
}

/** The newest dated copy among file names, or null. */
export function newestCopy(names) {
  const copies = names.filter((n) => /^pressplay-\d{4}-\d{2}-\d{2}\.sql\.gz$/.test(n)).sort();
  return copies.length ? copies[copies.length - 1] : null;
}

/**
 * Whether the load finished. psql exits 0 even when single statements fail
 * (the harmless Supabase ones), so anything else, a killed psql included
 * (code null), means the load stopped part-way.
 */
export function loadFinished(code) {
  return code === 0;
}

/**
 * Is a leftover temporary folder from an earlier run one to clear away?
 * `pid` is the process id that run saved in the folder (null when it saved none
 * yet), `alive` says whether that process still runs, and `ageMs` is how old the
 * folder is. A run still in progress is never touched; a folder with no saved id
 * is left alone for ten minutes, because a run may have only just created it.
 */
export function isStaleRestoreDir({ pid, alive, ageMs }) {
  if (Number.isInteger(pid) && pid > 0) return !alive;
  return ageMs > 10 * 60 * 1000;
}
