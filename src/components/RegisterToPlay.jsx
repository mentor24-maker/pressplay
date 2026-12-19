"use client";
/**
 * The Register to Play box (PP-61). Wraps a game: a visitor who is not signed in
 * sees the registration form over the game, which cannot be used until they
 * register. After registering the same box says so and offers Press Play,
 * which removes it. A signed-in player sees no box.
 *
 * The sign-in check runs here in the browser (the same /api/player the header
 * uses), so the game pages keep their 5-minute cache.
 */
import { useEffect, useState } from "react";
import RegisterForm from "@/app/register/RegisterForm";

export default function RegisterToPlay({ path, children }) {
  // checking: not known yet (game shown as normal); locked: signed out; open: free to play.
  // Only a real "no one is signed in" answer locks the game. A failed check lets them play,
  // so a sign-in service hiccup never shuts every reader out of a cached game page.
  const [stage, setStage] = useState("checking");
  useEffect(() => {
    let live = true;
    fetch("/api/player", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live) setStage(d && d.name === null ? "locked" : "open"); })
      .catch(() => { if (live) setStage("open"); });
    return () => { live = false; };
  }, []);

  const covered = stage === "locked";
  return (
    <div className="gamecover">
      <div inert={covered} aria-hidden={covered || undefined} className={covered ? "gamecover-under" : undefined}>{children}</div>
      {stage === "locked" && (
        <div className="gamecover-box" role="dialog" aria-label="Register to Play">
          <RegisterForm onPlay={() => setStage("open")} signInHref={`/login?next=${encodeURIComponent(path)}`} />
        </div>
      )}
    </div>
  );
}
