"use client";
/** The "New Page" form on /admin/pages (PP-49). */
import { useActionState } from "react";
import { createPageAction } from "./actions";

export default function NewPageForm() {
  const [state, run, pending] = useActionState(createPageAction, null);
  return (
    <form action={run} key={state?.nonce} style={{ display: "grid", gap: 6, maxWidth: 420, margin: "12px 0 24px" }}>
      <h3 style={{ margin: 0 }}>New Page</h3>
      <label>Title <input type="text" name="title" defaultValue={state?.values?.title || ""} style={{ width: "100%" }} /></label>
      <label>Address (Slug) <input type="text" name="slug" defaultValue={state?.values?.slug || ""} placeholder="about-us" style={{ width: "100%" }} /></label>
      <div><button className="btn" type="submit" disabled={pending}>{pending ? "Creating…" : "New Page"}</button></div>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
    </form>
  );
}
