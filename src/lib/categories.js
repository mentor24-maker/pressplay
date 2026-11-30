/**
 * PressPlay Today — the category labels readers see (PP-25).
 *
 * Each feed in data/feeds.json carries a short category code (`top`, `pol`,
 * `str`...). This is the one place that turns a code into its label, so the
 * home page and the admin page can never show different words for the same
 * category. src/lib/categories.test.mjs fails if a feed uses a code with no
 * label here.
 */
export const CATEGORY_LABELS = Object.freeze({
  top: "Top Story",
  pol: "Politics",
  biz: "Business",
  tec: "Technology",
  spt: "Sports",
  ent: "Entertainment",
  sci: "Science",
  loc: "Local",
  str: "Strange but True",
});

/** The label for a category code, or the code itself when it has no label. */
export function categoryLabel(code) {
  return Object.hasOwn(CATEGORY_LABELS, code) ? CATEGORY_LABELS[code] : code;
}
