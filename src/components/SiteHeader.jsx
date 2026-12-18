import Link from "next/link";

// Menu links go only to pages that exist today. The Games page (PP-40) adds its own.
export const MENU = [
  { href: "/", label: "Home" },
  { href: "/know-your-city", label: "Know Your City" },
];

export default function SiteHeader() {
  return (
    <header className="nav">
      <div className="wrap navin">
        <Link className="brand" href="/" aria-label="PressPlay Today home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width="40" height="40" />
          <span className="bt">Press<span>Play</span> <span className="bt-today">Today</span></span>
        </Link>
        <nav className="navlinks" aria-label="Main">
          {MENU.map((m) => <Link key={m.href} href={m.href}>{m.label}</Link>)}
        </nav>
      </div>
    </header>
  );
}
