"use client";
/** The header's player link (PP-60): "Login" when signed out on a browser a player has signed in on before (PP-147), else "Register to Play", "My Dashboard" (PP-138; it was the player's name) and "Sign out" when signed in. It re-reads on every page change and whenever registering or signing out announces a change. */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOutPlayer } from "@/app/login/actions";
import { checkPlayer } from "@/lib/playerAuth";

export const PLAYER_CHANGED = "pp-player-changed";

export default function PlayerNav() {
  const [name, setName] = useState(undefined); // undefined = not known yet
  const pathname = usePathname();
  const router = useRouter();
  const [known, setKnown] = useState(false); // a player has signed in on this browser before (PP-147)
  const [failed, setFailed] = useState(false); // the sign-in check could not answer (PP-65)
  const load = useCallback(() => {
    return checkPlayer(() => fetch("/api/player", { cache: "no-store" })).then(({ status, name, known }) => {
      setFailed(status === "unavailable");
      if (status !== "unavailable") { setName(name); setKnown(known); }
    });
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
    setKnown(true); // signing out keeps the browser known
    setFailed(false);
    router.push("/");
    router.refresh();
  }
  if (failed) {
    return (
      <span className="playernav playernav-failed" role="status">
        <span>Couldn&rsquo;t check sign-in</span>
        <button type="button" className="linkbtn" onClick={load}>Retry</button>
      </span>
    );
  }
  if (name) {
    return (
      <span className="playernav">
        <Link className="playername" href="/dashboard">My Dashboard</Link>
        <form onSubmit={signOut}><button type="submit" className="linkbtn">Sign out</button></form>
      </span>
    );
  }
  if (name === undefined) return null; // still checking: no "Register to Play" flash
  if (known) return <Link className="registerbtn" href="/login">Login</Link>;
  return <Link className="registerbtn" href="/register">Register to Play</Link>;
}
