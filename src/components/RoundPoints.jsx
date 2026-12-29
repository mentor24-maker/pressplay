"use client";
/**
 * Points shown as they are earned (PP-132): "+10" beside a right answer, the round's points at the end, and a moment for a new
 * level. The numbers come from /api/points-earned and nothing here works one out: the answer route pays after its reply, so
 * the page looks at the ledger a few times, and says the points will show on the dashboard if they have not arrived.
 * Nothing moves for people whose device asks for less movement (globals.css), and the text sits in polite live regions.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { chipFor, endOfRound, levelMoment, readToldLevel, saveToldLevel, LOOK_DELAYS } from "@/lib/roundView";

/** One look at the round: the reply, or null when it could not be had (nothing is shown then, never a guess). */
export async function lookAtRound(gameId) {
  try {
    const res = await fetch(`/api/points-earned${gameId === null ? "" : `?game=${gameId}`}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.ok ? data : null;
  } catch { return null; }
}

/** Notes the signed-in player's level without announcing it, so a later rise is a new one. Called when the page learns who is playing. */
export async function noteLevel() {
  const data = await lookAtRound(null);
  if (!data?.registered || !data.player || !data.level) return;
  const stored = readToldLevel(window.localStorage, data.player);
  if (stored === null) saveToldLevel(window.localStorage, data.player, data.level.min_points);
}

/** Looks, and looks again while `waiting(data)` says an award has not arrived, up to a few times. */
function useLooks(gameId, waiting) {
  const [state, setState] = useState({ data: null, done: false });
  useEffect(() => {
    let live = true;
    (async () => {
      for (let n = 0; ; n += 1) {
        await new Promise((r) => setTimeout(r, LOOK_DELAYS[Math.min(n, LOOK_DELAYS.length - 1)]));
        if (!live) return;
        const data = await lookAtRound(gameId);
        if (!live) return;
        const again = data && waiting(data) && n < LOOK_DELAYS.length;
        setState({ data: data ?? state.data, done: !again });
        if (!again) return;
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one run per mount: the parent remounts it for each question
  }, [gameId]);
  return state;
}

/** Beside a right answer. Mounts when the answer is known to be right; says nothing for a visitor or an earlier play. */
export function QuestionPoints({ gameId, question, picked }) {
  const { data, done } = useLooks(gameId, (d) => chipFor(d, question, picked).show === "wait");
  const chip = chipFor(data, question, picked);
  return (
    <span className="points-chip" role="status" aria-live="polite">
      {chip.show === "points" && <strong className="points-pop">+{chip.points} points</strong>}
      {chip.show === "wait" && done && "Your points will show on your dashboard shortly."}
      {chip.show === "before" && "You answered this one before, and your first answer is the one that counts."}
    </span>
  );
}

/** Under the score at the end of a round: what it earned (or would have), and a new level. */
export function RoundPoints({ gameId }) {
  const { data, done } = useLooks(gameId, (d) => endOfRound(d).waiting);
  const [level, setLevel] = useState(null);
  const end = endOfRound(data);
  useEffect(() => {
    if (!data?.registered || !data.player) return;
    const { announce, store } = levelMoment(readToldLevel(window.localStorage, data.player), data.level);
    if (announce) { setLevel(announce); }
    saveToldLevel(window.localStorage, data.player, store);
  }, [data]);
  return (
    <div className="points-end" role="status" aria-live="polite">
      {end.kind === "earned" && end.lines.length > 0 && (
        <>
          <p><strong>Points earned: {end.total.toLocaleString("en-US")}</strong></p>
          <ul>{end.lines.map((l) => <li key={l.label}>{l.label}: {l.points.toLocaleString("en-US")}</li>)}</ul>
        </>
      )}
      {end.kind === "earned" && end.waiting && done && <p>Some of your points will show on your <Link href="/dashboard/points">dashboard</Link> shortly.</p>}
      {end.kind === "before" && <p>You played this round before, and your first answer is the one that counts, so there are no points this time.</p>}
      {end.kind === "would" && end.total > 0 && (
        <>
          <p><strong>This round would have earned you {end.total.toLocaleString("en-US")} points.</strong></p>
          <ul>{end.lines.map((l) => <li key={l.label}>{l.label}: {l.points.toLocaleString("en-US")}</li>)}</ul>
          <p><Link className="btn" href="/register">Register free to keep your points</Link></p>
        </>
      )}
      {level && <p className="levelup"><strong>New level: {level.name}!</strong> You reached it with this round.</p>}
    </div>
  );
}
