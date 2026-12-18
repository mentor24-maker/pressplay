"use client";
/** The staff sign-in form (PP-45). Shows "Email or password is wrong." and stays on the page. */
import { useActionState } from "react";
import { signIn } from "./actions";

export default function LoginForm({ next }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} style={{ display: "grid", gap: 12, maxWidth: 320 }}>
      <input type="hidden" name="next" value={next} />
      <label>Email<br /><input type="email" name="email" required autoComplete="username" style={{ width: "100%" }} /></label>
      <label>Password<br /><input type="password" name="password" required autoComplete="current-password" style={{ width: "100%" }} /></label>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
