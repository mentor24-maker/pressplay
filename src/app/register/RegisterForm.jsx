"use client";
/** The player registration form (PP-60), also used in the results panel beside each game (PP-104), which shows the results in its place once PLAYER_CHANGED is sent. */
import { useActionState, useEffect } from "react";
import Link from "next/link";
import { registerPlayer } from "./actions";
import { PLAYER_CHANGED } from "@/components/PlayerNav";
import { afterRegistering } from "@/lib/afterRegistering";
import { EMAIL_TAKEN_LEAD, RESET_PATH } from "@/lib/playerAuth";

export default function RegisterForm({ signInHref = "/login" }) {
  const [state, action, pending] = useActionState(registerPlayer, null);
  const done = !!state?.done;
  useEffect(() => {
    if (!done) return;
    afterRegistering({
      post: () => fetch("/api/my-picks", { method: "POST", cache: "no-store", signal: AbortSignal.timeout(15000) }),
      announce: () => window.dispatchEvent(new Event(PLAYER_CHANGED)),
    });
  }, [done]);
  if (done) {
    return (
      <div className="playbox" role="status">
        <h2>You&apos;re registered, {state.name}!</h2>
        <p>Your account is ready and you are signed in.</p>
        <Link className="btn" href="/games">Press Play</Link>
      </div>
    );
  }
  return (
    <form action={action} className="playbox playform">
      <label>Display name<br /><input name="displayName" required maxLength={40} autoComplete="nickname" /></label>
      <label>Email<br /><input type="email" name="email" required autoComplete="email" /></label>
      <label>Password (8 characters or more)<br /><input type="password" name="password" required minLength={8} autoComplete="new-password" /></label>
      <label>Password again<br /><input type="password" name="again" required minLength={8} autoComplete="new-password" /></label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-9999px" }} />
      {state?.emailTaken
        ? <p role="alert"><strong>{EMAIL_TAKEN_LEAD} <Link href={signInHref}>Sign in</Link> with your existing password, or <Link href={RESET_PATH}>reset it</Link>.</strong></p>
        : state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Registering…" : "Register to Play"}</button>
      <p>Already registered? <Link href={signInHref}>Sign in</Link></p>
    </form>
  );
}
