"use client";
/** One story's Hide / Unhide button (PP-56), with the action's plain result beside it. */
import { useActionState } from "react";
import { hideStoryAction, unhideStoryAction } from "./actions";

export default function StoryButtons({ guid, hidden }) {
  const [state, run, pending] = useActionState(hidden ? unhideStoryAction : hideStoryAction, null);
  return (
    <form action={run}>
      <input type="hidden" name="guid" value={guid} />
      <button type="submit" className="btn" disabled={pending}>
        {pending ? "Working…" : hidden ? "Unhide" : "Hide"}
      </button>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      {state?.message && <p role="status">{state.message}</p>}
    </form>
  );
}
