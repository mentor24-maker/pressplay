import Link from "next/link";
import { MENU } from "./SiteHeader";

export default function SiteFooter() {
  return (
    <footer>
      <div className="wrap foot">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" width="34" height="34" />
        <span className="ft">Press<span>Play</span> Today</span>
        <nav className="footlinks" aria-label="Footer">
          {MENU.map((m) => <Link key={m.href} href={m.href}>{m.label}</Link>)}
        </nav>
        <p>pressplay.today · Where the news becomes a game.</p>
      </div>
    </footer>
  );
}
