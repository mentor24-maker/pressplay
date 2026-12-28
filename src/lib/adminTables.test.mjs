// PP-84: the admin's tables (Alphire UX 8.1 to 8.9, 3.8, 10.3): sorting, search, the shared look and the pages that use it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ariaSort, filterRows, nextSort, sortRows } from "./adminTables.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
const admin = (f) => readFileSync(join(root, "src/app/admin", f), "utf8");
const css = admin("admin.css");

const columns = [
  { key: "name", label: "Name" },
  { key: "score", label: "Score", type: "number" },
  { key: "when", label: "When", type: "date" },
];
const rows = [
  { id: 1, values: { name: "banana", score: 5, when: 300 } },
  { id: 2, values: { name: "Apple", score: 9, when: 100 } },
  { id: 3, values: { name: "cherry", score: 5, when: null } },
  { id: 4, values: { name: "apple pie", score: 1, when: 200 } },
];
const ids = (list) => list.map((r) => r.id);

test("text sorts A to Z ignoring case; the other way flips it", () => {
  assert.deepEqual(ids(sortRows(rows, columns, { key: "name", dir: "asc" })), [2, 4, 1, 3]);
  assert.deepEqual(ids(sortRows(rows, columns, { key: "name", dir: "desc" })), [3, 1, 4, 2]);
});

test("numbers sort as numbers, and rows that tie keep the page's own order (Stories keeps highest score first)", () => {
  assert.deepEqual(ids(sortRows(rows, columns, { key: "score", dir: "desc" })), [2, 1, 3, 4]);
  assert.deepEqual(ids(sortRows(rows, columns, { key: "score", dir: "asc" })), [4, 1, 3, 2]);
});

test("a missing value sorts last whichever way the column goes", () => {
  assert.equal(ids(sortRows(rows, columns, { key: "when", dir: "asc" })).at(-1), 3);
  assert.equal(ids(sortRows(rows, columns, { key: "when", dir: "desc" })).at(-1), 3);
});

test("sorting leaves its input alone, and no sort keeps the page's order", () => {
  const before = ids(rows);
  sortRows(rows, columns, { key: "name", dir: "asc" });
  assert.deepEqual(ids(rows), before);
  assert.deepEqual(ids(sortRows(rows, columns, null)), before);
});

test("pressing a heading: a new text column starts A to Z, a number or date starts highest first, the same column flips", () => {
  assert.deepEqual(nextSort(null, columns[0]), { key: "name", dir: "asc" });
  assert.deepEqual(nextSort(null, columns[1]), { key: "score", dir: "desc" });
  assert.deepEqual(nextSort({ key: "score", dir: "desc" }, columns[1]), { key: "score", dir: "asc" });
  assert.deepEqual(nextSort({ key: "score", dir: "asc" }, columns[0]), { key: "name", dir: "asc" });
});

test("aria-sort says which way the sorted column goes and 'none' for the rest", () => {
  const sort = { key: "score", dir: "desc" };
  assert.equal(ariaSort(sort, columns[1]), "descending");
  assert.equal(ariaSort({ key: "score", dir: "asc" }, columns[1]), "ascending");
  assert.equal(ariaSort(sort, columns[0]), "none");
  assert.equal(ariaSort(null, columns[0]), "none");
});

test("search needs every word, ignores case, looks at every column, and nothing typed keeps every row", () => {
  assert.deepEqual(ids(filterRows(rows, "APPLE")), [2, 4]);
  assert.deepEqual(ids(filterRows(rows, "apple pie")), [4]);
  assert.deepEqual(ids(filterRows(rows, "pie apple")), [4]);
  assert.deepEqual(ids(filterRows(rows, "300")), [1]);
  // A date column is searched by the words shown, never by the milliseconds it sorts on.
  const dated = [
    { id: 1, values: { name: "a", when: 1766700000000 }, cells: { when: "Dec 25, 2026" } },
    { id: 2, values: { name: "b", when: 1700000000000 }, cells: { when: "Nov 14, 2023" } },
  ];
  const dateCols = [{ key: "name" }, { key: "when", type: "date" }];
  assert.deepEqual(ids(filterRows(dated, "dec 25", dateCols)), [1]);
  assert.deepEqual(ids(filterRows(dated, "1766", dateCols)), []);
  assert.deepEqual(ids(filterRows(dated, "17", dateCols)), []);
  assert.deepEqual(ids(filterRows(rows, "zzz")), []);
  assert.equal(filterRows(rows, "  "), rows);
  assert.equal(filterRows(rows, undefined), rows);
});

test("the pages use the shared table: sortable headings, search where a list can grow, and Stories opens highest score first", () => {
  for (const f of ["stories", "sources", "coverage", "clicks", "pages", "events", "questions", "users", "players"]) assert.match(admin(`${f}/page.jsx`), /<AdminTable\b/, `${f} draws its table with AdminTable`);
  assert.match(admin("stories/page.jsx"), /initialSort=\{\{ key: "score", dir: "desc" \}\}/);
  for (const [f, label] of [["stories", "Stories"], ["pages", "Pages"], ["events", "Events"], ["questions", "Questions"], ["subscribers", "Subscribers"], ["users", "Users"]]) assert.match(admin(`${f}/page.jsx`), new RegExp(`search="${label}"`), `${f} has search`);
  assert.match(admin("stories/page.jsx"), /searchScope=/, "Stories says its search covers only the stories listed");
  assert.match(admin("players/page.jsx"), /<input type="search" name="q"/, "Players keeps its own search");
  assert.doesNotMatch(admin("players/page.jsx"), /search="/, "Players does not get a second search box");
});

test("a sortable heading is a button inside the cell with aria-sort, search can be cleared, and the table sits in a scrolling wrap", () => {
  const table = admin("AdminTable.jsx");
  assert.match(table, /<th key=\{c\.key\} scope="col" className=\{c\.long \? "cell-long" : undefined\} aria-sort=/);
  assert.match(table, /<button type="button" className="admin-sort"/);
  assert.match(table, /setQuery\(""\)/);
  assert.match(table, /<div className="table-wrap">/);
  assert.match(css, /\.table-wrap \{[^}]*max-height: max\(20rem, calc\(100vh - 10rem\)\)[^}]*overflow: auto/);
  assert.match(css, /\.admin-table th \{[^}]*position: sticky;[^}]*top: 0;/, "the heading row stays while the rows scroll (8.3)");
  assert.match(css, /\.admin-table th \{[^}]*var\(--table-head-pad-y\) var\(--table-cell-pad-x\)[^}]*background: var\(--table-head-bg\)[^}]*color: var\(--table-head-ink\)[^}]*font-weight: 700;[^}]*text-align: left/);
  assert.match(css, /\.admin-table td \{[^}]*var\(--table-row-pad-y\) var\(--table-cell-pad-x\)/);
  assert.doesNotMatch(css, /\.admin-table[^{]*\{[^}]*min-width:\s*\d+px/, "no table has a fixed min-width in pixels (8.4)");
});

test("a 40-character word never pushes the page sideways: free-text cells and cards wrap anywhere, headings and short cells never break inside a word (10.3)", () => {
  assert.match(css, /\.admin-table td\.cell-long \{[^}]*overflow-wrap: anywhere/);
  assert.match(css, /\.admin-table th\.cell-long,\s*\.alphire-admin \.admin-table td\.cell-long \{[^}]*min-width: 10rem/);
  assert.doesNotMatch(css, /\.admin-table (th|td) \{[^}]*overflow-wrap: anywhere/, "a short cell or heading must not break mid-word");
  assert.match(css, /\.admin-table th \{[^}]*white-space: nowrap/);
  assert.match(css, /\.admin-table td\.cell-date \{[^}]*white-space: nowrap/);
  assert.match(css, /\.admin-sort svg \{[^}]*flex-shrink: 0/, "the sort icon never shrinks");
  assert.match(css, /\.story:not\(\.public-look \*\) \{[^}]*overflow-wrap: anywhere/);
});

test("no style attribute on the screens that draw tables or cards (8.9)", () => {
  for (const f of ["AdminTable.jsx", "stories/page.jsx", "sources/page.jsx", "coverage/page.jsx", "clicks/page.jsx", "pages/page.jsx", "questions/page.jsx", "questions/QuestionStatus.jsx", "events/page.jsx", "events/EventButtons.jsx", "users/page.jsx", "users/UserForms.jsx", "players/page.jsx", "players/PlayerForms.jsx", "subscribers/page.jsx", "subscribers/SubscriberButtons.jsx", "games/page.jsx"]) {
    assert.doesNotMatch(admin(f), /\sstyle=/, `${f} has an inline style`);
  }
});

test("row actions that are icons carry an aria-label and a stroke width of 1; Hide and Unhide stay words (3.8, 3.10, 10.1)", () => {
  for (const [f, name] of [["players/PlayerForms.jsx", "Trash2"], ["users/UserForms.jsx", "UserMinus"]]) {
    const text = admin(f);
    assert.match(text, new RegExp(`<${name} aria-hidden="true" size=\\{14\\} strokeWidth=\\{1\\} />`));
    assert.match(text, /btn-icon btn-danger" aria-label=/);
  }
  assert.match(admin("stories/StoryButtons.jsx"), /\{pending \? "Working…" : hidden \? "Unhide" : "Hide"\}/);
  assert.match(css, /\.btn-icon:not\(\.public-look \*\) \{[^}]*width: var\(--icon-btn-size\)/);
  assert.match(css, /\.btn-icon\.btn-sm:not\(\.public-look \*\) \{[^}]*width: var\(--icon-btn-size-sm\)/);
});

test("Games filters are two labelled lists and a Clear button, kept in the address, and the dashboard's links still match them", () => {
  const games = admin("games/page.jsx");
  assert.match(games, /<Form action="\/admin\/games" className="table-tools">/, "next/form: no page reload, and the Filter button is never rebuilt");
  assert.match(games, /<select name="type" key=\{addressKey\}/, "the lists restart from the address, so Clear and Back are right");
  assert.match(games, /<select name="status" key=\{addressKey\}/);
  assert.match(games, /const addressKey = `\$\{type \|\| ""\}\|\$\{status \|\| ""\}`/, "both lists restart when either value in the address changes, so Clear drops an unsent pick in the other list");
  assert.match(games, /import Form from "next\/form"/);
  assert.match(games, /<span>Type<\/span>\s*<select name="type" key=\{addressKey\} defaultValue=\{type \|\| ""\}>/);
  assert.match(games, /<span>Status<\/span>\s*<select name="status" key=\{addressKey\} defaultValue=\{status \|\| ""\}>/);
  assert.match(games, /href="\/admin\/games" className="btn">Clear</);
  assert.match(games, /<article className="story"/, "Games stays a list of cards in the shared card style");
  const dash = admin("page.jsx");
  for (const m of dash.matchAll(/\/admin\/games\?([^"`'\s]*)/g)) assert.match(m[1], /^(type|status)=/, `the dashboard link ?${m[1]} still uses the address Games reads`);
});

test("a Status column of healthy and quiet feeds reverses on the second press", () => {
  const cols = [{ key: "status", label: "Status" }];
  const rows = [
    { id: 1, values: { status: "OK" } },
    { id: 2, values: { status: "Quiet: nothing new in 24 hours" } },
    { id: 3, values: { status: "OK" } },
  ];
  assert.deepEqual(sortRows(rows, cols, { key: "status", dir: "asc" }).map((r) => r.id), [1, 3, 2]);
  assert.deepEqual(sortRows(rows, cols, { key: "status", dir: "desc" }).map((r) => r.id), [2, 1, 3]);
});
