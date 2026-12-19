"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";

// The phone menu. A <details> stays open across page changes (the layout is
// not redrawn), so close it whenever the page changes or a link is tapped.
export default function NavFold({ menu, player }) {
  const ref = useRef(null);
  const pathname = usePathname();
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);
  return (
    <details className="navfold" ref={ref}>
      <summary aria-label="Menu"><span /><span /><span /></summary>
      <nav aria-label="Main (menu)">
        {menu.map((m) => (
          <Link key={m.href} href={m.href} onClick={() => { if (ref.current) ref.current.open = false; }}>{m.label}</Link>
        ))}
        {player && <div className="foldplayer">{player}</div>}
      </nav>
    </details>
  );
}
