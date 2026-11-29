## 2026-11-28 — Keep the main article, not the first article element on a page (#15)

When an outlet allows PressPlay to keep its full stories, PressPlay reads the
story's web page and keeps the article's paragraphs. It used to keep whatever
was in the first "article" block on the page. On many news sites that first
block is a small "related story" card, so we would have kept one teaser line
instead of the story.

Now it looks at every article block on the page and keeps the one with the most
paragraph text, which is the real story. If two are the same size, the earlier
one wins. Pages with no article block work exactly as before. A new test puts a
short card ahead of a real story and checks that only the story's text is kept.

Nothing changes on the live site yet, since no outlet has full copy switched on.
