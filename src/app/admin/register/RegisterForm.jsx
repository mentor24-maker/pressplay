"use client";
/** The invited person's password form (PP-47). A bad or used link replaces the form with the plain message. */
import { useActionState } from "react";
import { register } from "./actions";

export default function RegisterForm({ tokenHash, type }) {
  const [state, action, pending] = useActionState(register, null);
  if (state?.invalid) return <p role="alert"><strong>{state.error}</strong></p>;
  return (
    <form action={action} className="form">
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value={type} />
      <label className="field"><span>Choose a Password</span><input type="password" name="password" required minLength={8} autoComplete="new-password" className="w-short" /></label>
      <label className="field"><span>Type It Again</span><input type="password" name="again" required minLength={8} autoComplete="new-password" className="w-short" /></label>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button type="submit" className="btn btn-save" disabled={pending}>{pending ? "Saving…" : "Set Password and Continue"}</button>
    </form>
  );
}
