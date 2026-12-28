/** The one renderer for a built page's blocks (PP-49), so the public page and the admin preview show exactly the same thing. Text is always plain text: React escapes it, and no HTML is ever stored. */
import Link from "next/link";
import StoryLink from "./StoryLink";
import AskNewsroomForm from "./AskNewsroomForm";
import NewsletterSignupForm from "./NewsletterSignupForm";
import SponsorMessage, { SponsorBody } from "./SponsorMessage";
import { isSponsorRunning } from "@/lib/sitePages";
import { categoryLabel } from "@/lib/categories";
import { formatStoryTime } from "@/lib/storyTime";

function paragraphs(text) {
  return String(text || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

/** `blocks` come from resolveBlocks (src/lib/sitePages.js), which fills in a game card's `card` and the headlines' `stories`. */
/** `countClicks` is false in the admin preview, so staff looking at a page are not counted as readers (PP-97). `pageSlug` tells an Ask the Newsroom form which page it sits on, and `canSend` is false in the preview, where the form cannot be sent (PP-99, PP-101). `staffPreview` (admin preview only) shows a Sponsor Message whatever the date, with a staff-only line when it is outside its dates (PP-102). */
export default function PageBlocks({ blocks, countClicks = true, pageSlug = "", canSend = true, staffPreview = false }) {
  if (!Array.isArray(blocks)) return null;
  return blocks.map((b, i) => {
    if (b?.type === "heading") return <h2 key={i}>{b.text}</h2>;
    if (b?.type === "text") {
      return <div key={i}>{paragraphs(b.text).map((p, j) => <p key={j} style={{ whiteSpace: "pre-line" }}>{p}</p>)}</div>;
    }
    if (b?.type === "button" && typeof b.href === "string") {
      const style = { display: "inline-block", margin: "8px 0", textDecoration: "none" };
      return (
        <p key={i}>
          {b.href.startsWith("/")
            ? <Link className="btn" href={b.href} style={style}>{b.label}</Link>
            : <a className="btn" href={b.href} rel="noopener noreferrer" style={style}>{b.label}</a>}
        </p>
      );
    }
    if (b?.type === "game" && b.card) {
      return (
        <div key={i} className="newscard" style={{ margin: "12px 0" }}>
          <span className="chip">{b.card.type}</span>
          <h3>{b.card.title}</h3>
          {b.card.href && <Link className="btn" href={b.card.href} style={{ display: "inline-block", textDecoration: "none" }}>Play</Link>}
        </div>
      );
    }
    if (b?.type === "sponsor") {
      if (!staffPreview) return <SponsorMessage key={i} block={b} />;
      return (
        <div key={i}>
          {!isSponsorRunning(b) && <p className="sub" role="note"><strong>Staff only:</strong> this message is not showing to readers. It runs {b.start} to {b.end} (Mountain time).</p>}
          <SponsorBody block={b} />
        </div>
      );
    }
    if (b?.type === "ask") return <AskNewsroomForm key={i} page={pageSlug} canSend={canSend} heading={b.heading} intro={b.intro} />;
    if (b?.type === "newsletter") return <NewsletterSignupForm key={i} page={pageSlug} canSend={canSend} heading={b.heading} consent={b.consent} />;
    if (b?.type === "headlines" && Array.isArray(b.stories)) {
      if (!b.stories.length) return <p key={i} className="sub">No stories yet.</p>;
      return (
        <ul key={i} style={{ listStyle: "none", padding: 0 }}>
          {b.stories.map((s) => (
            <li key={s.id} style={{ margin: "10px 0" }}>
              <StoryLink story={s.id} url={s.url} count={countClicks}>{s.title}</StoryLink>
              <div className="newsmeta">{categoryLabel(s.category)} · {s.source}{formatStoryTime(s.published_at) ? ` · ${formatStoryTime(s.published_at)}` : ""}</div>
            </li>
          ))}
        </ul>
      );
    }
    return null;
  });
}
