"use client";
/** The two settings forms (PP-130). A saved name tells the header to read it again (PLAYER_CHANGED). */
import { useActionState, useEffect } from "react";
import { changeDisplayName, changeLeaderboard } from "./actions";
import { PLAYER_CHANGED } from "@/components/PlayerNav";

export function NameForm({ name }) {
  const [state, action, pending] = useActionState(changeDisplayName, null);
  const saved = state?.done ? state.name : null;
  useEffect(() => { if (saved) window.dispatchEvent(new Event(PLAYER_CHANGED)); }, [saved]);
  return (
    <form action={action} className="playform">
      <label>Display name<br /><input name="displayName" required maxLength={40} defaultValue={name} autoComplete="nickname" /></label>
      <p className="dash-note">Everyone can see this name, so do not use your email address. Names are not case-sensitive: no one else can have the same name in other capitals.</p>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      {saved && <p role="status"><strong>Saved. You are now {saved}.</strong></p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Saving…" : "Save name"}</button>
    </form>
  );
}

export function LeaderboardForm({ hidden }) {
  const [state, action, pending] = useActionState(changeLeaderboard, null);
  const now = state?.done ? state.hidden : hidden;
  return (
    <form action={action} className="playform">
      <p>{now ? "You have left the leaderboard. Your name and points will not be shown on it." : "You are on the leaderboard. Your display name and points can be shown on it."}</p>
      <input type="hidden" name="choice" value={now ? "show" : "hide"} />
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      {state?.done && <p role="status"><strong>{state.hidden ? "Saved. You have left the leaderboard." : "Saved. You are back on the leaderboard."}</strong></p>}
      <button className="btn" type="submit" disabled={pending}>{pending ? "Saving…" : now ? "Rejoin the leaderboard" : "Leave the leaderboard"}</button>
    </form>
  );
}
