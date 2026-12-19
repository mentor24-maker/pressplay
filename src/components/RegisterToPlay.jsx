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
import { useCallback, useEffect, useState } from "react";
import RegisterForm from "@/app/register/RegisterForm";
import { checkPlayer } from "@/lib/playerAuth";

export default function RegisterToPlay({ path, children }) {
  // checking: not known yet (game shown as normal); locked: signed out; open: free to play.
  // Only a real "no one is signed in" answer locks the game. A failed check lets them play,
  // so a sign-in service hiccup never shuts every reader out of a cached game page.
  const [stage, setStage] = useState("checking");
  const [failed, setFailed] = useState(false); // the sign-in check could not answer (PP-65): show a Retry note, game stays open
  const check = useCallback(() => {
    return checkPlayer(() => fetch("/api/player", { cache: "no-store" })).then(({ status }) => {
      setFailed(status === "unavailable");
      setStage(status === "signed-out" ? "locked" : "open");
    });
  }, []);
  useEffect(() => { check(); }, [check]);

  const covered = stage === "locked";
  return (
    <>
    {failed && (
      <p className="signin-note" role="status">
        We couldn&rsquo;t check your sign-in. <button type="button" className="linkbtn" onClick={check}>Retry</button>
      </p>
    )}
    <div className="gamecover">
      <div inert={covered} aria-hidden={covered || undefined} className={covered ? "gamecover-under" : undefined}>{children}</div>
      {stage === "locked" && (
        <div className="gamecover-box" role="dialog" aria-label="Register to Play">
          <RegisterForm onPlay={() => setStage("open")} signInHref={`/login?next=${encodeURIComponent(path)}`} />
        </div>
      )}
    </div>
    </>
  );
}
