"use client";
/** The form on /events for sending in an event (PP-100). A refused send keeps what was typed (the form is drawn again with it, under a new key), and says why in plain words. */
import { useActionState } from "react";
import { submitEvent } from "./actions";
import { THANKS, MAX_TITLE, MAX_PLACE, MAX_DESCRIPTION, MAX_LINK } from "@/lib/communityEvents";

const FIELDS = ["title", "when", "place", "description", "link"];

// A dropped connection makes the server action throw; catch it here so the form stays and keeps what was typed.
async function send(previous, formData) {
  try {
    return await submitEvent(previous, formData);
  } catch {
    const values = Object.fromEntries(FIELDS.map((f) => [f, typeof formData.get(f) === "string" ? formData.get(f) : ""]));
    return { error: "Your event could not be sent. Please check your connection and try again.", values, nonce: Date.now() };
  }
}

export default function EventForm({ preview = false }) {
  const [state, action, pending] = useActionState(send, null);
  if (state?.done) {
    return (
      <div className="playbox" role="status">
        <h3>Thank you!</h3>
        <p>{THANKS}</p>
      </div>
    );
  }
  const v = state?.values || {};
  return (
    <form action={action} className="playbox playform eventform" key={state?.nonce || "new"}>
      {preview && <p><strong>This is a preview copy of the site, so nothing you send here is saved.</strong></p>}
      <label>Title<br /><input name="title" required maxLength={MAX_TITLE} defaultValue={v.title || ""} /></label>
      <label>Date and Time (Mountain time)<br /><input type="datetime-local" name="when" required defaultValue={v.when || ""} /></label>
      <label>Place<br /><input name="place" required maxLength={MAX_PLACE} defaultValue={v.place || ""} /></label>
      <label>Short Description<br /><textarea name="description" required maxLength={MAX_DESCRIPTION} rows={4} defaultValue={v.description || ""} /></label>
      <label>Link (optional)<br /><input type="url" name="link" maxLength={MAX_LINK} placeholder="https://" defaultValue={v.link || ""} /></label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-9999px" }} />
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Sending…" : "Send in Your Event"}</button>
    </form>
  );
}
