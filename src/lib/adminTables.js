/**
 * The admin tables' sorting and search (PP-84, Alphire UX 8.6 and 8.7), as plain
 * functions so a test can run them without a browser. src/app/admin/AdminTable.jsx
 * draws the table and calls these. No `@/` imports, so `node --test` loads it.
 *
 * A column has a `type`: "text" (A to Z first), "number" or "date" (highest or
 * newest first). A row is { id, values: { [columnKey]: sortable value }, cells:
 * { [columnKey]: what to draw } }. A missing value sorts last whichever way the
 * column goes, and rows that tie keep the order they came in (the page's own order).
 */

/** The longest search the box takes. */
export const SEARCH_MAX = 100;

/** A value as the words search looks through. */
const words = (v) => (v == null ? "" : String(v).toLowerCase());

/**
 * Rows whose values contain every word typed (case does not matter). Nothing typed keeps every row.
 * A date column is searched by the words shown in its cell ("Dec 25, 2026"), not by the
 * milliseconds it sorts on, so what you see is what you can find.
 */
export function filterRows(rows, query, columns = []) {
  const dateKeys = new Set(columns.filter((c) => c.type === "date").map((c) => c.key));
  const terms = words(String(query || "").slice(0, SEARCH_MAX)).split(/\s+/).filter(Boolean);
  if (!terms.length) return rows;
  return rows.filter((row) => {
    const hay = Object.entries(row.values || {})
      .map(([key, v]) => (dateKeys.has(key) ? (typeof row.cells?.[key] === "string" ? row.cells[key] : "") : v))
      .map(words).join("\n");
    return terms.every((t) => hay.includes(t));
  });
}

/** The sort after pressing a column's heading button: the same column flips; a new one starts at its natural end. */
export function nextSort(current, column) {
  if (current?.key === column.key) return { key: column.key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key: column.key, dir: column.type === "number" || column.type === "date" ? "desc" : "asc" };
}

/** The `aria-sort` of a heading cell: "ascending", "descending" or "none" (never absent on a sortable column). */
export function ariaSort(sort, column) {
  if (sort?.key !== column.key) return "none";
  return sort.dir === "asc" ? "ascending" : "descending";
}

const compareText = (a, b) => String(a).localeCompare(String(b), "en", { sensitivity: "base", numeric: true });

/** The rows in the sort's order (a new array; the input is left alone). No sort keeps the page's order. */
export function sortRows(rows, columns, sort) {
  const column = columns.find((c) => c.key === sort?.key);
  if (!column) return [...rows];
  const sign = sort.dir === "asc" ? 1 : -1;
  const numeric = column.type === "number" || column.type === "date";
  const missing = (v) => v == null || v === "" || (numeric && Number.isNaN(Number(v)));
  return rows
    .map((row, i) => ({ row, i }))
    .sort((x, y) => {
      const a = x.row.values?.[column.key];
      const b = y.row.values?.[column.key];
      if (missing(a) || missing(b)) return missing(a) === missing(b) ? x.i - y.i : missing(a) ? 1 : -1;
      const c = numeric ? Number(a) - Number(b) : compareText(a, b);
      return c === 0 ? x.i - y.i : sign * c;
    })
    .map((x) => x.row);
}
