"use client";
/** The player registration form (PP-60), also used inside the Register to Play box on the games (PP-61: onPlay makes Press Play a button that closes the box). On success the same box shows the confirmation and a Press Play button. */
import { useActionState, useEffect } from "react";
import Link from "next/link";
import { registerPlayer } from "./actions";
import { PLAYER_CHANGED } from "@/components/PlayerNav";

export default function RegisterForm({ onPlay, signInHref = "/login" }) {
  const [state, action, pending] = useActionState(registerPlayer, null);
  const done = !!state?.done;
  useEffect(() => { if (done) window.dispatchEvent(new Event(PLAYER_CHANGED)); }, [done]);
  if (done) {
    return (
      <div className="playbox" role="status">
        <h2>You&apos;re registered, {state.name}!</h2>
        <p>Your account is ready and you are signed in.</p>
        {onPlay ? <button className="btn" type="button" onClick={onPlay}>Press Play</button> : <Link className="btn" href="/games">Press Play</Link>}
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
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Registering…" : "Register to Play"}</button>
      <p>Already registered? <Link href={signInHref}>Sign in</Link></p>
    </form>
  );
}
