import Link from "next/link";

// Menu links go only to pages that exist today. The Games page (PP-40) adds its own.
export const MENU = [
  { href: "/", label: "Home" },
  { href: "/know-your-city", label: "Know Your City" },
];

export default function SiteHeader() {
  return (
    <>
      <div className="topstrip"><p>Less scrolling. More discovery. &nbsp;/&nbsp; Where the news becomes a game.</p></div>
      <header className="nav">
        <div className="wrap navin">
          <Link className="brand" href="/" aria-label="PressPlay Today home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="PressPlay Today" width="180" height="50" />
          </Link>
          <nav className="navlinks" aria-label="Main">
            {MENU.map((m) => <Link key={m.href} href={m.href}>{m.label}</Link>)}
          </nav>
          <details className="navfold">
            <summary aria-label="Menu"><span /><span /><span /></summary>
            <nav aria-label="Main (menu)">
              {MENU.map((m) => <Link key={m.href} href={m.href}>{m.label}</Link>)}
            </nav>
          </details>
        </div>
      </header>
    </>
  );
}
