"use client";
/** The header's player link (PP-60): "Register to Play" when signed out, the player's name and "Sign out" when signed in. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOutPlayer } from "@/app/login/actions";

export default function PlayerNav() {
  const [name, setName] = useState(undefined); // undefined = not known yet
  const pathname = usePathname();
  useEffect(() => {
    let live = true;
    fetch("/api/player", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { name: null }))
      .then((d) => { if (live) setName(d.name || null); })
      .catch(() => { if (live) setName(null); });
    return () => { live = false; };
  }, [pathname]);
  if (name) {
    return (
      <span className="playernav">
        <span className="playername">{name}</span>
        <form action={signOutPlayer}><button type="submit" className="linkbtn">Sign out</button></form>
      </span>
    );
  }
  return <Link className="registerbtn" href="/register">Register to Play</Link>;
}
