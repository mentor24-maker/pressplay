"use client";
/**
 * Points shown as they are earned (PP-132): "+10" beside a right answer, the round's points at the end, and a moment for a new
 * level. The numbers come from /api/points-earned and nothing here works one out: the answer route pays after its reply, so
 * the page looks at the ledger a few times, and says the points will show on the dashboard if they have not arrived.
 * Whether an answer is a first answer comes from /api/answers (`status`), never from the page's memory or the clock.
 * Nothing moves for people whose device asks for less movement (globals.css), and the text sits in polite live regions.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { PLAYER_CHANGED } from "@/components/PlayerNav";
import { badgeMoment, chipFor, endOfRound, levelMoment, lookUntil, readToldBadges, readToldLevel, saveToldBadges, saveToldLevel } from "@/lib/roundView";

/** One look at the round: the reply, or null when it could not be had (nothing is shown then, never a guess). */
export async function lookAtRound(gameId) {
  try {
    const res = await fetch(`/api/points-earned${gameId === null ? "" : `?game=${gameId}`}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.ok ? data : null;
  } catch { return null; }
}

const SOON = "We could not show your points just now. If you are signed in, they will show on your dashboard shortly.";

/** Looks, and looks again while `waiting(data)` says an award has not arrived (or a look failed), up to a few times; looks afresh when the sign-in changes. */
function useLooks(gameId, waiting, enabled, linger) {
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
      look: () => lookAtRound(gameId), waiting, linger, alive: () => live,
      onLook: ({ data, done }) => setState((s) => ({ data: data ?? s.data, done })),
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one run per mount and sign-in change: the parent remounts it for each question
  }, [gameId, enabled, signIn]);
  return state;
}

/** Beside an answer that was right. `status` is what the answer's reply said ("first", "before", "unsaved", "unknown"); says nothing for a visitor. */
export function QuestionPoints({ gameId, question, status }) {
  const { data, done } = useLooks(gameId, (d) => chipFor(d, question, status).show === "wait", status === "first");
  const chip = chipFor(data, question, status);
  return (
    <span className="points-chip" role="status" aria-live="polite">
      {chip.show === "points" && <strong className="points-pop">+{chip.points} points</strong>}
      {chip.show === "wait" && done && "Your points will show on your dashboard shortly."}
      {chip.show === "none" && done && !data && SOON}
      {chip.show === "before" && "You answered this one before, and your first answer is the one that counts."}
      {chip.show === "unsaved" && "This answer was not saved, so it earns no points."}
      {chip.show === "unknown" && SOON}
    </span>
  );
}

/** Under the score at the end of a round: what it earned (or would have), and a new level. `outcomes` is what each answer's reply said, [{ key, status }]. */
export function RoundPoints({ gameId, outcomes }) {
  const { data, done } = useLooks(gameId, (d) => endOfRound(d, outcomes).waiting, outcomes.some((o) => o.status === "first"), (d) => !!d?.registered);
  const [level, setLevel] = useState(null);
  const [badges, setBadges] = useState([]);
  const end = endOfRound(data, outcomes);
  useEffect(() => {
    if (end.kind !== "earned" || !data?.player) return;
    const { announce, store } = levelMoment(readToldLevel(window.localStorage, data.player), data.level, data.points, data.paid);
    if (announce) { setLevel(announce); saveToldLevel(window.localStorage, data.player, store); }
  }, [data, end.kind]);
  useEffect(() => {
    if (end.kind !== "earned" || !data?.player) return;
    const { announce, store } = badgeMoment(readToldBadges(window.localStorage, data.player), data.badges);
    if (announce.length) { setBadges((now) => [...now, ...announce.filter((b) => !now.some((n) => n.key === b.key))]); saveToldBadges(window.localStorage, data.player, store); }
  }, [data, end.kind]);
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
      {end.kind === "unsaved" && <p>Your answers were not saved this time, so there are no points.</p>}
      {end.kind === "unknown" && <p>{SOON}</p>}
      {end.kind === "would" && end.total > 0 && (
        <>
          <p><strong>This round would have earned you {end.total.toLocaleString("en-US")} points.</strong></p>
          <ul>{end.lines.map((l) => <li key={l.label}>{l.label}: {l.points.toLocaleString("en-US")}</li>)}</ul>
          <p><Link className="btn" href="/register">Register free to keep your points</Link></p>
        </>
      )}
      {badges.length > 0 && (
        <div className="badge-new">
          {badges.map((b) => (
            <p key={b.key} className="levelup">
              {b.picture && <img className="badge-pic" src={`/badges/${b.picture}.svg`} alt={`${b.name} badge`} width="48" height="48" />}
              <strong>New badge: {b.name}!</strong> {b.description}
            </p>
          ))}
          <p><Link href="/dashboard">See all your badges</Link></p>
        </div>
      )}
      {level && <p className="levelup"><strong>New level: {level.name}!</strong> You reached it with this round.</p>}
    </div>
  );
}
