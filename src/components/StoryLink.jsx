"use client";
/**
 * A link to the outlet's own article that also counts the click (PP-97). The
 * link is a plain link: it opens the article at once, exactly as before, and
 * the count is sent on the side. A failed or blocked count never stops it.
 * `count={false}` (the admin page preview) switches counting off. A middle
 * click fires `auxclick`, not `click`, so it is counted too; a right-click
 * also fires `auxclick` but opens nothing, so it is not.
 */
import { visitorId } from "./recordGameEvent";
import { countsAuxButton } from "@/lib/storyClicks";

export default function StoryLink({ story, url, count = true, children, ...rest }) {
  const report = () => {
    if (!count) return;
    try {
      const visitor = visitorId();
      if (!visitor) return;
      fetch("/api/story-clicks", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ story, visitor }) }).catch(() => {});
    } catch { /* not counted; the link still opens */ }
  };
  return <a href={url} target="_blank" rel="noreferrer" onClick={report} onAuxClick={(event) => { if (countsAuxButton(event.button)) report(); }} {...rest}>{children}</a>;
}
