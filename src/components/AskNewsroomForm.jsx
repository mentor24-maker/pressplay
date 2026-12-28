"use client";
/** The Ask the Newsroom form (PP-99). It sends from the browser to /api/questions, so a built page (cached for minutes) holds nothing personal. A failed send keeps everything typed. `canSend` is false in the admin's page preview. */
import { useId, useState } from "react";

export default function AskNewsroomForm({ page, canSend = true, heading, intro }) {
  const id = useId();
  const [values, setValues] = useState({ question: "", name: "", email: "", website: "" });
  const [state, setState] = useState({ phase: "idle", text: "" });
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));

  async function send(e) {
    e.preventDefault();
    if (!canSend || state.phase === "sending") return;
    setState({ phase: "sending", text: "" });
    try {
      const res = await fetch("/api/questions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, page }) });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.message) { setState({ phase: "done", text: body.message }); return; }
      setState({ phase: "error", text: body.error || "Your question was not sent. Please try again later." });
    } catch {
      setState({ phase: "error", text: "Your question was not sent because the connection failed. Please try again." });
    }
  }

  return (
    <section className="playbox playform" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{heading}</h2>
      {intro ? <p style={{ whiteSpace: "pre-line" }}>{intro}</p> : null}
      {state.phase === "done" ? (
        <p role="status"><strong>{state.text}</strong></p>
      ) : (
        <form onSubmit={send}>
          <label htmlFor={`${id}-q`}>Your Question or Story Idea<br />
            <textarea id={`${id}-q`} rows={5} required maxLength={1000} value={values.question} onChange={set("question")} />
          </label>
          <label htmlFor={`${id}-n`}>Name (optional)<br />
            <input id={`${id}-n`} type="text" maxLength={80} autoComplete="name" value={values.name} onChange={set("name")} />
          </label>
          <label htmlFor={`${id}-e`}>Email (optional)<br />
            <input id={`${id}-e`} type="email" maxLength={254} autoComplete="email" value={values.email} onChange={set("email")} />
          </label>
          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={values.website} onChange={set("website")} style={{ position: "absolute", left: "-9999px" }} />
          <p className="sub">Only the newsroom sees what you send. Nothing sent is published.</p>
          {state.phase === "error" && <p role="alert"><strong>{state.text}</strong></p>}
          {!canSend && <p role="status">This is a preview: the form shows how it will look but cannot be sent.</p>}
          <button className="btn" type="submit" disabled={!canSend || state.phase === "sending"}>{state.phase === "sending" ? "Sending…" : "Send"}</button>
        </form>
      )}
    </section>
  );
}
