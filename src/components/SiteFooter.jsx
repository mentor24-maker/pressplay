import Link from "next/link";
import { MENU } from "./SiteHeader";

export default function SiteFooter() {
  return (
    <footer>
      <div className="wrap foot">
        <div className="footl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="PressPlay Today" width="190" height="60" />
          <p>Stay curious. Play with purpose. Follow the source.</p>
          <p>© 2026 Press Play Today.</p>
        </div>
        <nav className="footlinks" aria-label="Footer">
          {MENU.flatMap((m) => [m, ...(m.children || [])]).map((m) => <Link key={m.href} href={m.href}>{m.label}</Link>)}
          <Link href="/how-points-work">How Points Work</Link>
        </nav>
      </div>
    </footer>
  );
}
