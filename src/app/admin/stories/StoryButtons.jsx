"use client";
/** One story's Hide / Unhide button (PP-56). Its result goes to the admin's message strip (PP-82), naming the story. */
import { useActionState } from "react";
import { hideStoryAction, unhideStoryAction } from "./actions";
import { useResult, HeldError } from "../MessageStrip";

export default function StoryButtons({ guid, hidden, title = "" }) {
  const [state, run, pending] = useActionState(hidden ? unhideStoryAction : hideStoryAction, null);
  const source = `story:${guid}`;
  const held = useResult(source, state, pending, { subject: title ? `Story "${title}"` : "Story", working: title ? `Story "${title}": Working…` : "" });
  return (
    <form action={run}>
      <input type="hidden" name="guid" value={guid} />
      <button type="submit" className="btn" disabled={pending}>
        {pending ? "Working…" : hidden ? "Unhide" : "Hide"}
      </button>
      <HeldError source={source} text={held} />
    </form>
  );
}
