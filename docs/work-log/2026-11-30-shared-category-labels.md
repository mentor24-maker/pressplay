## 2026-11-30 — Move category labels into one shared file for home and admin (#27)

Every story belongs to a category, stored as a short code like `top` or
`str`. Readers see a friendly label instead ("Top Story", "Strange but
True"). That list of labels was written out twice, once for the home page
and once for the private admin page, so changing one and forgetting the
other would have made the two pages disagree.

Now the list lives in one file, `src/lib/categories.js`, and both pages
read from it. A new automatic check also reads the feed list and fails,
naming the feed, if anyone adds a feed whose category has no label, so a
raw code like `xyz` can't slip onto the page unnoticed. Nothing readers see
has changed.
