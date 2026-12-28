"use client";
/** One event's Approve and Decline buttons (PP-100). The button for the status it already has is off. Its result goes to the admin's message strip, naming the event. */
import { decideEvent } from "./actions";
import { useReportedAction, HeldError } from "../MessageStrip";

export default function EventButtons({ id, status, title = "" }) {
  const source = `event:${id}`;
  const [state, run, pending, held] = useReportedAction(source, decideEvent, { subject: title ? `Event "${title}"` : "Event" });
  return (
    <form action={run} className="row-form">
      <input type="hidden" name="id" value={id} />
      <button type="submit" name="status" value="approved" className="btn btn-sm" disabled={pending || status === "approved"}>{pending ? "Working…" : "Approve"}</button>
      <button type="submit" name="status" value="declined" className="btn btn-sm" disabled={pending || status === "declined"}>{pending ? "Working…" : "Decline"}</button>
      <HeldError source={source} text={held} />
    </form>
  );
}
