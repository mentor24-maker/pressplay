import Link from "next/link";
import NavFold from "./NavFold";
import PlayerNav from "./PlayerNav";

// Menu links go only to pages that exist today. The four games sit in a drop-down under Games (PP-138); Games itself still opens the Games page.
export const MENU = [
  { href: "/", label: "Home" },
  {
    href: "/games",
    label: "Games",
    children: [
      { href: "/daily-news-quiz", label: "Daily News Quiz" },
      { href: "/know-your-city", label: "Know Your City" },
      { href: "/fact-fiction-satire", label: "Fact, Fiction, or Satire" },
      { href: "/what-happens-next", label: "What Happens Next?" },
    ],
  },
  { href: "/events", label: "Events" },
  { href: "/leaderboard", label: "Leaderboard" },
];

export default function SiteHeader() {
  return (
    <>
      <div className="topstrip"><p>Less scrolling. More discovery. &nbsp;/&nbsp; Where the news becomes a game.</p></div>
      <header className="nav">
        <div className="wrap navin">
          <Link className="brand" href="/" aria-label="PressPlay Today home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="PressPlay Today" width="190" height="60" />
          </Link>
          <nav className="navlinks" aria-label="Main">
            {MENU.map((m) => m.children ? (
              <div key={m.href} className="navdrop">
                <Link href={m.href} aria-haspopup="true">{m.label}</Link>
                <div className="navdrop-list">
                  {m.children.map((c) => <Link key={c.href} href={c.href}>{c.label}</Link>)}
                </div>
              </div>
            ) : <Link key={m.href} href={m.href}>{m.label}</Link>)}
          </nav>
          <div className="navplayer"><PlayerNav /></div>
          <NavFold menu={MENU} player={<PlayerNav />} />
        </div>
      </header>
    </>
  );
}
