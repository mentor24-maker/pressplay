/**
 * A Sponsor Message as readers see it (PP-102). Plain text only; React escapes it.
 * Whether it shows is decided on the server, on every visit (the built page is
 * drawn fresh, src/app/[slug]/page.jsx), so an ended message is never sent.
 * Nothing is recorded about the reader.
 */
export default function SponsorBody({ block }) {
  return (
    <aside className="sponsor" aria-label="Paid sponsor message">
      <span className="chip">Paid sponsor</span>
      <h3>{block.name}</h3>
      <p>{block.message}</p>
      <a className="btn" href={block.href} rel="sponsored noopener noreferrer" style={{ display: "inline-block", textDecoration: "none" }}>Visit {block.name}</a>
    </aside>
  );
}
