/** The one renderer for a built page's blocks (PP-49), so the public page and (slice 2) the admin preview show exactly the same thing. Text is always plain text: React escapes it, and no HTML is ever stored. */
import Link from "next/link";

function paragraphs(text) {
  return String(text || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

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
    return null;
  });
}
