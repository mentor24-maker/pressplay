"use client";
/** The header's player link (PP-60): "Register to Play" when signed out, the player's name and "Sign out" when signed in. It re-reads on every page change and whenever registering or signing out announces a change. */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOutPlayer } from "@/app/login/actions";

export const PLAYER_CHANGED = "pp-player-changed";

export default function PlayerNav() {
  const [name, setName] = useState(undefined); // undefined = not known yet
  const pathname = usePathname();
  const router = useRouter();
  const load = useCallback(() => {
    return fetch("/api/player", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { name: null }))
      .then((d) => setName(d.name || null))
      .catch(() => setName(null));
  }, []);
  useEffect(() => { load(); }, [pathname, load]);
  useEffect(() => {
    window.addEventListener(PLAYER_CHANGED, load);
    return () => window.removeEventListener(PLAYER_CHANGED, load);
  }, [load]);
  async function signOut(e) {
    e.preventDefault();
    await signOutPlayer();
    setName(null);
    router.push("/");
    router.refresh();
  }
  if (name) {
    return (
      <span className="playernav">
        <span className="playername">{name}</span>
        <form onSubmit={signOut}><button type="submit" className="linkbtn">Sign out</button></form>
      </span>
    );
  }
  return <Link className="registerbtn" href="/register">Register to Play</Link>;
}
