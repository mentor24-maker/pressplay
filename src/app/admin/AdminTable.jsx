"use client";
/**
 * The admin's one table (PP-84, Alphire UX 8.1 to 8.9). It draws the shared table
 * look in a wrap that scrolls inside itself with its heading row fixed, a sort
 * button in each sortable heading (`aria-sort` on the cell), and, where a list can
 * grow, a search box with a Clear button. The rules for sorting and searching are
 * in src/lib/adminTables.js.
 *
 *   columns: [{ key, label, type?: "text" | "number" | "date", sortable?: false, long?: true }]
 *   (`long` marks a cell of free text, which may break inside a word; every other cell breaks only between words)
 *   rows:    [{ id, values: { [key]: sortable, searchable value }, cells: { [key]: what to draw }, quiet?: true }]
 *
 * The page builds each row's `cells` (links, buttons, words) on the server, so a
 * row's buttons keep their own forms and actions. `search` is the box's label
 * ("Stories" gives "Search Stories"); leave it out where the page has its own
 * search. `searchScope` says so when the search covers only some of what is stored.
 */
import { useId, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { SEARCH_MAX, ariaSort, filterRows, nextSort, sortRows } from "@/lib/adminTables";

function SortIcon({ dir }) {
  const Icon = dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ChevronsUpDown;
  return <Icon aria-hidden="true" size={14} strokeWidth={1} />;
}

export default function AdminTable({ columns, rows, initialSort = null, search = null, searchScope = "", empty = "Nothing to show yet." }) {
  const [sort, setSort] = useState(initialSort);
  const [query, setQuery] = useState("");
  const hintId = useId();
  const shown = useMemo(() => sortRows(filterRows(rows, query, columns), columns, sort), [rows, columns, query, sort]);
  const searching = query.trim() !== "";

  return (
    <>
      {search && (
        <div className="table-tools">
          <label className="field-inline">
            <span>Search {search}</span>
            <input type="search" value={query} maxLength={SEARCH_MAX} onChange={(e) => setQuery(e.target.value)}
              className="w-short" aria-describedby={searchScope ? hintId : undefined} />
          </label>
          {query && <button type="button" className="btn" onClick={() => setQuery("")}>Clear</button>}
          {searchScope && <span id={hintId} className="field-hint">{searchScope}</span>}
        </div>
      )}
      <p className="sr-only" role="status" aria-live="polite">{searching ? `${shown.length} of ${rows.length} shown.` : ""}</p>
      {shown.length > 0 ? (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                {columns.map((c) => {
                  const sortable = c.sortable !== false;
                  const current = sort?.key === c.key ? sort.dir : null;
                  return (
                    <th key={c.key} scope="col" className={c.long ? "cell-long" : undefined} aria-sort={sortable ? ariaSort(sort, c) : undefined}>
                      {sortable ? (
                        <button type="button" className="admin-sort" onClick={() => setSort(nextSort(sort, c))}>
                          <span>{c.label}</span><SortIcon dir={current} />
                        </button>
                      ) : c.label}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className={r.quiet ? "row-quiet" : undefined}>
                  {columns.map((c) => <td key={c.key} className={c.long ? "cell-long" : c.type === "date" ? "cell-date" : undefined}>{r.cells?.[c.key]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="sub">{searching ? `Nothing matches "${query.trim()}". Choose Clear to see the whole list.` : empty}</p>
      )}
    </>
  );
}
