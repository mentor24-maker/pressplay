"use client";
/** The Draft Now block at the top of Admin > Games (PP-70): one button per playable game's drafter. A run can take over four minutes, so its working line stays in the message strip until the run ends, and the drafter's report line lands there too (PP-82). */
import { useActionState } from "react";
import { draftNowAction } from "./actions";
import { useResult, HeldError } from "../MessageStrip";

function DraftForm({ name, label }) {
  const [state, run, pending] = useActionState(draftNowAction, null);
  const source = `draft:${name}`;
  const held = useResult(source, state, pending, { subject: label, working: `${label}: Drafting… this can take a few minutes.` });
  return (
    <form action={run}>
      <input type="hidden" name="drafter" value={name} />
      <button type="submit" className="btn" disabled={pending}>{pending ? "Working…" : label}</button>
      <HeldError source={source} text={held} />
    </form>
  );
}

export default function DraftNowButtons({ drafters }) {
  return (
    <section>
      <p><strong>Draft Now:</strong> make a fresh draft by hand. The $10 monthly cap still applies. Daily News Quiz, Know Your City and Fact, Fiction, or Satire make at most one draft a day; What Happens Next? only skips stories it has already asked about, so each press can spend more.</p>
      <div className="btn-row">
        {drafters.map((d) => <DraftForm key={d.name} name={d.name} label={d.label} />)}
      </div>
    </section>
  );
}
