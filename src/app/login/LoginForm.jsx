"use client";
/** The player sign-in form (PP-60). */
import { useActionState } from "react";
import Link from "next/link";
import { signInPlayer } from "./actions";

export default function LoginForm({ next = "" }) {
  const [state, action, pending] = useActionState(signInPlayer, null);
  return (
    <form action={action} className="playbox playform">
      <input type="hidden" name="next" value={next} />
      <label>Email<br /><input type="email" name="email" required autoComplete="username" /></label>
      <label>Password<br /><input type="password" name="password" required autoComplete="current-password" /></label>
      <p><Link href="/reset-password">Lost Password?</Link></p>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
      <p>New here? <Link href="/register">Register to Play</Link></p>
    </form>
  );
}
