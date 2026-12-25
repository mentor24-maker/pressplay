/** The admin's title row (PP-80, Alphire UX 4.1 to 4.4): an optional trail, the one <h1> with the screen's buttons at its right, and at most one short line under it. */
import Link from "next/link";

/** The longest line allowed under a title (Alphire UX 4.3); a longer note goes below as ordinary text. */
export const NOTE_MAX = 150;

/** The way down on a screen that nests: [[label, href], ...] with the screen's own name last and no link. Games › New Game. */
export function Trail({ trail }) {
  if (!trail?.length) return null;
  return (
    <nav className="admin-trail" aria-label="Trail">
      <ol>
        {trail.map(([label, href], i) => (
          <li key={label + i}>{href && i < trail.length - 1 ? <Link href={href}>{label}</Link> : label}</li>
        ))}
      </ol>
    </nav>
  );
}

/** `title` is the plain name of the screen; `note` one sentence of at most 150 characters (a longer one is drawn below the row, as ordinary text); `children` the main button(s), drawn at the right. */
export default function TitleRow({ title, trail, note, children }) {
  const short = typeof note === "string" && note.length <= NOTE_MAX;
  return (
    <>
      <header className="admin-titlerow">
        <Trail trail={trail} />
        <div className="admin-titlebar">
          <h1>{title}</h1>
          {children ? <div className="admin-actions">{children}</div> : null}
        </div>
        {short ? <p className="admin-note">{note}</p> : null}
      </header>
      {note && !short ? <p className="sub">{note}</p> : null}
    </>
  );
}
