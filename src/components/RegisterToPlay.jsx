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
  // checking: not known yet; locked: signed out; open: free to play
  const [stage, setStage] = useState("checking");
  useEffect(() => {
    let live = true;
    fetch("/api/player", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { name: null }))
      .then((d) => { if (live) setStage(d.name ? "open" : "locked"); })
      .catch(() => { if (live) setStage("locked"); });
    return () => { live = false; };
  }, []);

  const covered = stage !== "open";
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
