"use client";
/** Rate what the AI wrote (PP-111): one press for Good or Needs Work, then optional reasons and a note. Each question saves on its own, and a rating can be changed. */
import Link from "next/link";
import { useState } from "react";
import { RATINGS, REASONS, MAX_NOTE, kindLabel } from "@/lib/gameFeedback";
import { rateAction } from "../../train/actions";
import { useReportedAction, HeldError } from "../../MessageStrip";

/** The reasons and note for a rating already given. Held in state, so a refused save keeps them. */
function Details({ id, n, item }) {
  const source = `rate:${id}:${item.key}:details`;
  const [, run, pending, held] = useReportedAction(source, rateAction, { subject: `Number ${n}`, saved: true });
  const [reasons, setReasons] = useState(item.mine.reasons);
  const [note, setNote] = useState(item.mine.note);
  const good = item.mine.rating === "good";
  return (
    <form action={run} className="form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="item" value={item.key} />
      <input type="hidden" name="rating" value={item.mine.rating} />
      <div className="btn-row" role="group" aria-label={good ? "What was good" : "What was wrong"}>
        {REASONS[item.mine.rating].map((r) => (
          <label key={r} className="check">
            <input type="checkbox" name="reason" value={r} checked={reasons.includes(r)} onChange={(e) => setReasons(e.target.checked ? [...reasons, r] : reasons.filter((x) => x !== r))} />
            {r}
          </label>
        ))}
      </div>
      <label className="field"><span>{good ? "What should it do more of? (Optional)" : "What would make it better? (Optional)"}</span>
        <textarea name="note" rows={2} maxLength={MAX_NOTE} value={note} onChange={(e) => setNote(e.target.value)} className="w-long" />
      </label>
      <button type="submit" className="btn btn-save btn-sm" disabled={pending}>{pending ? "Saving…" : "Save Details"}</button>
      <HeldError source={source} text={held} />
    </form>
  );
}

function RateItem({ id, n, item }) {
  const source = `rate:${id}:${item.key}`;
  const [, run, pending, held] = useReportedAction(source, rateAction, { subject: `Number ${n}`, saved: true });
  return (
    <li>
      <p>{item.title}</p>
      {item.details.map((d) => <p key={d} className="field-hint">{d}</p>)}
      {item.edited ? <p className="field-hint">An editor rewrote this one. The AI learns from the change, so there is nothing to rate.</p> : (
        <>
          <form action={run} className="btn-row">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="item" value={item.key} />
            {Object.entries(RATINGS).map(([value, label]) => (
              <button key={value} type="submit" name="rating" value={value} className="btn btn-sm" aria-pressed={item.mine?.rating === value} disabled={pending || item.mine?.rating === value}>{label}</button>
            ))}
            <HeldError source={source} text={held} />
          </form>
          {item.mine && <Details key={item.mine.rating} id={id} n={n} item={item} />}
        </>
      )}
    </li>
  );
}

export default function RateGame({ id, kind, items, lessons }) {
  return (
    <>
      <p className="sub">Your ratings teach the AI how your newsroom likes {kindLabel(kind)}. <Link href={`/admin/train/${kind}`}>See what it has learned</Link></p>
      <ol className="rate-list">{items.map((item, i) => <RateItem key={item.key} id={id} n={i + 1} item={item} />)}</ol>
      {lessons.length > 0 && (
        <details>
          <summary>The {lessons.length === 1 ? "lesson" : `${lessons.length} lessons`} this game was written with</summary>
          <ul>{lessons.map((l) => <li key={l}>{l}</li>)}</ul>
        </details>
      )}
    </>
  );
}
