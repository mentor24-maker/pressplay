"use client";
/** The staff sign-in form (PP-45). Shows "Email or password is wrong." and stays on the page. */
import { useActionState } from "react";
import { signIn } from "./actions";

export default function LoginForm({ next }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="form">
      <input type="hidden" name="next" value={next} />
      <label className="field"><span>Email</span><input type="email" name="email" required autoComplete="username" className="w-short" /></label>
      <label className="field"><span>Password</span><input type="password" name="password" required autoComplete="current-password" className="w-short" /></label>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button type="submit" className="btn btn-primary" disabled={pending}>{pending ? "Signing In…" : "Sign In"}</button>
    </form>
  );
}
