"use client";
/** The two forms of /reset-password (PP-140): ask for the email, then choose the new password. */
import { useActionState } from "react";
import Link from "next/link";
import { requestReset, choosePassword } from "./actions";

export function AskForm() {
  const [state, action, pending] = useActionState(requestReset, null);
  if (state?.sent) return <div className="playbox" role="status"><p>{state.message}</p></div>;
  return (
    <form action={action} className="playbox playform">
      <label>Email<br /><input type="email" name="email" required autoComplete="email" /></label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-9999px" }} />
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Sending…" : "Send Reset Link"}</button>
      <p><Link href="/login">Back to sign in</Link></p>
    </form>
  );
}

export function ChooseForm({ tokenHash }) {
  const [state, action, pending] = useActionState(choosePassword, null);
  if (state?.invalid) {
    return (
      <div className="playbox">
        <p role="alert"><strong>{state.error}</strong></p>
        <p><Link className="btn" href="/reset-password">Send a New Link</Link></p>
      </div>
    );
  }
  return (
    <form action={action} className="playbox playform">
      <input type="hidden" name="token_hash" value={tokenHash} />
      <label>New password (8 characters or more)<br /><input type="password" name="password" required minLength={8} autoComplete="new-password" /></label>
      <label>Password again<br /><input type="password" name="again" required minLength={8} autoComplete="new-password" /></label>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Saving…" : "Save New Password"}</button>
    </form>
  );
}
