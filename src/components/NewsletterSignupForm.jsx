"use client";
/** The Newsletter Signup form (PP-101). It sends from the browser to /api/subscribe, so a built page (cached for minutes) holds nothing personal. It sends the consent sentence it showed, so the saved wording is the wording the reader saw. A failed send keeps what was typed. `canSend` is false in the admin's page preview. */
import { useId, useState } from "react";

export default function NewsletterSignupForm({ page, canSend = true, heading, consent }) {
  const id = useId();
  const [values, setValues] = useState({ email: "", website: "" });
  const [state, setState] = useState({ phase: "idle", text: "" });
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));

  async function send(e) {
    e.preventDefault();
    if (!canSend || state.phase === "sending") return;
    setState({ phase: "sending", text: "" });
    try {
      const res = await fetch("/api/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, consent, page }) });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.message) { setState({ phase: "done", text: body.message }); return; }
      setState({ phase: "error", text: body.error || "Your signup was not saved. Please try again later." });
    } catch {
      setState({ phase: "error", text: "Your signup was not saved because the connection failed. Please try again." });
    }
  }

  return (
    <section className="playbox playform askform" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{heading}</h2>
      {state.phase === "done" ? (
        <p role="status"><strong>{state.text}</strong></p>
      ) : (
        <form onSubmit={send}>
          <label htmlFor={`${id}-e`}>Email
            <input id={`${id}-e`} type="email" required maxLength={254} autoComplete="email" value={values.email} onChange={set("email")} />
          </label>
          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={values.website} onChange={set("website")} className="trapfield" />
          <p className="sub">{consent}</p>
          {state.phase === "error" && <p role="alert"><strong>{state.text}</strong></p>}
          {!canSend && <p role="status">This is a preview: the form shows how it will look but cannot be sent.</p>}
          <button className="btn" type="submit" disabled={!canSend || state.phase === "sending"}>{state.phase === "sending" ? "Signing up…" : "Sign Up"}</button>
        </form>
      )}
    </section>
  );
}
