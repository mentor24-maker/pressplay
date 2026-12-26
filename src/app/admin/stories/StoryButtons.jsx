"use client";
/** One story's Hide / Unhide button (PP-56). Its result goes to the admin's message strip (PP-82), naming the story. */
import { hideStoryAction, unhideStoryAction } from "./actions";
import { useReportedAction, HeldError } from "../MessageStrip";

export default function StoryButtons({ guid, hidden, title = "" }) {
  const source = `story:${guid}`;
  const [state, run, pending, held] = useReportedAction(source, hidden ? unhideStoryAction : hideStoryAction, { subject: title ? `Story "${title}"` : "Story", working: title ? `Story "${title}": Working…` : "" });
  return (
    <form action={run}>
      <input type="hidden" name="guid" value={guid} />
      <button type="submit" className="btn btn-sm" disabled={pending}>
        {pending ? "Working…" : hidden ? "Unhide" : "Hide"}
      </button>
      <HeldError source={source} text={held} />
    </form>
  );
}
