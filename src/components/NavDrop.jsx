"use client";

import { useState } from "react";
import Link from "next/link";

// One top-menu item with a drop-down (PP-138). It opens on hover and on
// keyboard focus (CSS), and closes when a link in it is clicked: the header
// is not redrawn on a page change, so without this the list stays open over
// the new page. It opens again once the pointer leaves and comes back, and
// Escape closes it for keyboard users.
export default function NavDrop({ item }) {
  const [closed, setClosed] = useState(false);
  const close = (e) => {
    setClosed(true);
    e.currentTarget.blur(); // :focus-within would keep the list open
  };
  return (
    <div
      className={closed ? "navdrop navdrop-closed" : "navdrop"}
      onMouseLeave={() => setClosed(false)}
      onFocus={(e) => {
        // Focus arriving from outside (a Tab back to the menu) reopens the list.
        if (closed && !e.currentTarget.contains(e.relatedTarget)) setClosed(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setClosed(true);
          if (document.activeElement) document.activeElement.blur();
        }
      }}
    >
      <Link href={item.href} aria-haspopup="true" onClick={close}>{item.label}</Link>
      <div className="navdrop-list">
        {item.children.map((c) => <Link key={c.href} href={c.href} onClick={close}>{c.label}</Link>)}
      </div>
    </div>
  );
}
