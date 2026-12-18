/** The one renderer for a built page's blocks (PP-49), so the public page and the admin preview show exactly the same thing. Text is always plain text: React escapes it, and no HTML is ever stored. */
import Link from "next/link";
import { categoryLabel } from "@/lib/categories";
import { formatStoryTime } from "@/lib/storyTime";

function paragraphs(text) {
  return String(text || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

/** `blocks` come from resolveBlocks (src/lib/sitePages.js), which fills in a game card's `card` and the headlines' `stories`. */
export default function PageBlocks({ blocks }) {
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
    if (b?.type === "headlines" && Array.isArray(b.stories)) {
      if (!b.stories.length) return <p key={i} className="sub">No stories yet.</p>;
      return (
        <ul key={i} style={{ listStyle: "none", padding: 0 }}>
          {b.stories.map((s) => (
            <li key={s.id} style={{ margin: "10px 0" }}>
              <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>
              <div className="newsmeta">{categoryLabel(s.category)} · {s.source}{formatStoryTime(s.published_at) ? ` · ${formatStoryTime(s.published_at)}` : ""}</div>
            </li>
          ))}
        </ul>
      );
    }
    return null;
  });
}
