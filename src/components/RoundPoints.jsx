"use client";
/**
 * Points shown as they are earned (PP-132): "+10" beside a right answer, the round's points at the end, and a moment for a new
 * level. The numbers come from /api/points-earned and nothing here works one out: the answer route pays after its reply, so
 * the page looks at the ledger a few times, and says the points will show on the dashboard if they have not arrived.
 * Whether an answer is a first answer comes from /api/answers (`fresh`), never from the page's memory or the clock.
 * Nothing moves for people whose device asks for less movement (globals.css), and the text sits in polite live regions.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { PLAYER_CHANGED } from "@/components/PlayerNav";
import { chipFor, endOfRound, levelMoment, lookUntil, noteMoment, readToldLevel, saveToldLevel } from "@/lib/roundView";

/** One look at the round: the reply, or null when it could not be had (nothing is shown then, never a guess). */
export async function lookAtRound(gameId) {
  try {
    const res = await fetch(`/api/points-earned${gameId === null ? "" : `?game=${gameId}`}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.ok ? data : null;
  } catch { return null; }
}

/** Notes the signed-in player's level without announcing it, when the page learns who is playing: a level reached some other way
 *  (a paid prediction, a visit elsewhere) is stored now, so only a rise during a round is announced as that round's. */
export async function noteLevel() {
  const data = await lookAtRound(null);
  if (!data?.registered || !data.player || !data.level) return;
  const store = noteMoment(readToldLevel(window.localStorage, data.player), data.level);
  if (store !== null) saveToldLevel(window.localStorage, data.player, store);
}

const SOON = "We could not show your points just now. If you are signed in, they will show on your dashboard shortly.";

/** Looks, and looks again while `waiting(data)` says an award has not arrived (or a look failed), up to a few times; looks afresh when the sign-in changes. */
function useLooks(gameId, waiting, enabled) {
  const [state, setState] = useState({ data: null, done: !enabled });
  const [signIn, setSignIn] = useState(0);
  useEffect(() => {
    const changed = () => setSignIn((n) => n + 1);
    window.addEventListener(PLAYER_CHANGED, changed);
    return () => window.removeEventListener(PLAYER_CHANGED, changed);
  }, []);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    setState((s) => ({ data: s.data, done: false }));
    lookUntil({
      look: () => lookAtRound(gameId), waiting, alive: () => live,
      onLook: ({ data, done }) => setState((s) => ({ data: data ?? s.data, done })),
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one run per mount and sign-in change: the parent remounts it for each question
  }, [gameId, enabled, signIn]);
  return state;
}

/** Beside an answer that was right. `fresh` is what the answer's reply said; says nothing for a visitor. */
export function QuestionPoints({ gameId, question, fresh }) {
  const { data, done } = useLooks(gameId, (d) => chipFor(d, question, fresh).show === "wait", fresh === true);
  const chip = chipFor(data, question, fresh);
  return (
    <span className="points-chip" role="status" aria-live="polite">
      {chip.show === "points" && <strong className="points-pop">+{chip.points} points</strong>}
      {chip.show === "wait" && done && "Your points will show on your dashboard shortly."}
      {chip.show === "none" && done && !data && SOON}
      {chip.show === "before" && "You answered this one before, and your first answer is the one that counts."}
    </span>
  );
}

/** Under the score at the end of a round: what it earned (or would have), and a new level. `freshKeys` are the questions answered for the first time. */
export function RoundPoints({ gameId, freshKeys }) {
  const { data, done } = useLooks(gameId, (d) => endOfRound(d, freshKeys).waiting, freshKeys.length > 0);
  const [level, setLevel] = useState(null);
  const end = endOfRound(data, freshKeys);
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
      {end.kind === "none" && done && !data && <p>{SOON}</p>}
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
