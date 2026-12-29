/**
 * PressPlay Today — which newsroom a request belongs to (PP-126).
 *
 * Each newsroom keeps its own feedback, ratings and AI lessons (PP-113 added
 * the `newsroom_id` columns). The newsroom is never taken from a page or a
 * form: the server works it out from the signed-in person's `staff` row.
 *
 * The database gives a row that names no newsroom to newsroom 1, so a save that
 * forgets would land there silently. Every function that reads or saves
 * feedback or lessons therefore takes the newsroom as a required argument and
 * refuses a missing one with `needNewsroom`, never a quiet newsroom 1.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */

/** The first newsroom: the one that exists today. Use it only where the first newsroom is meant on purpose. */
export const FIRST_NEWSROOM = 1;

/** The newsroom number, or an error: a call that leaves it out must fail, never fall back to the first newsroom. */
export function needNewsroom(id) {
  if (!Number.isInteger(id) || id <= 0) throw new Error("no newsroom was named, so nothing was read or saved");
  return id;
}

/**
 * The newsroom of a `staff` row ({ newsroom_id }), or null when the person has none.
 * Someone who is an admin only through STAFF_ADMIN_EMAILS has no row and counts as the first newsroom.
 * A row that does not name a newsroom is an error: the page says so and shows nobody's feedback.
 */
export function newsroomFor(row) {
  if (!row) return FIRST_NEWSROOM;
  if (!Number.isInteger(row.newsroom_id) || row.newsroom_id <= 0) throw new Error("your staff record does not name a newsroom");
  return row.newsroom_id;
}

/**
 * The `event_key` a newsroom's lesson update is booked under in `ai_spend`, which also has its own newsroom column.
 * The first newsroom keeps the bare kind, so its history still reads; any other puts its number in front ("2:local-quiz").
 */
export function spendKey(newsroomId, kind) {
  return needNewsroom(newsroomId) === FIRST_NEWSROOM ? kind : `${newsroomId}:${kind}`;
}

/**
 * The newsroom a drafting script is run for: `--newsroom <id>` or `--newsroom=<id>`, the first newsroom when left out (PP-137).
 * Returns the number; throws a plain sentence when the flag has no whole number after it.
 */
export function newsroomFromArgs(argv) {
  const at = argv.findIndex((a) => a === "--newsroom" || a.startsWith("--newsroom="));
  if (at < 0) return FIRST_NEWSROOM;
  const raw = argv[at].includes("=") ? argv[at].slice("--newsroom=".length) : argv[at + 1];
  if (!/^[1-9]\d{0,9}$/.test(String(raw ?? ""))) throw new Error("--newsroom needs a newsroom number, such as --newsroom 2");
  return Number(raw);
}
