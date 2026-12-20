"use client";
/** The Draft now block at the top of Admin > Games (PP-70): one button per playable game's drafter, with the drafter's report line beside it. */
import { useActionState } from "react";
import { draftNowAction } from "./actions";

function DraftForm({ name, label }) {
  const [state, run, pending] = useActionState(draftNowAction, null);
  return (
    <form action={run}>
      <input type="hidden" name="drafter" value={name} />
      <button type="submit" className="btn" disabled={pending}>{pending ? "Working…" : label}</button>
      {state?.error && <p role="alert"><strong>{state.error}</strong></p>}
      {state?.message && <p role="status">{state.message}</p>}
    </form>
  );
}

export default function DraftNowButtons({ drafters }) {
  return (
    <section>
      <p><strong>Draft now:</strong> make a fresh draft by hand. The $10 monthly cap still applies. Daily News Quiz, Know Your City and Fact, Fiction, or Satire make at most one draft a day; What Happens Next? only skips stories it has already asked about, so each press can spend more.</p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
        {drafters.map((d) => <DraftForm key={d.name} name={d.name} label={d.label} />)}
      </div>
    </section>
  );
}
