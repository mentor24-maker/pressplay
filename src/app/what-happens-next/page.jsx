/**
 * PressPlay Today — the What Happens Next? page (PP-42).
 *
 * Shows the questions staff have published from /admin/games: open ones to
 * pick, answered ones with the real result. A draft is never shown.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { listPredictions, todayMountain } from "@/lib/whatHappensNext";
import WhatHappensNextGame from "./WhatHappensNextGame";
import RegisterToPlay from "@/components/RegisterToPlay";

export const revalidate = 300; // re-render at most every 5 minutes
export const metadata = { title: "What Happens Next? — PressPlay Today" };

export default async function WhatHappensNext() {
  const supabase = supabaseAdmin();
  let predictions = [];
  let failure = null;
  if (supabase) {
    try { predictions = await listPredictions(supabase, todayMountain()); } catch (err) { failure = err.message; }
  }

  return (
    <main className="wrap">
      <h1>What Happens Next?</h1>
      <p className="sub">Pick what you think happens next, lock it in, and come back for the result. Correct picks earn points. There are no prizes.</p>
      {!supabase && <p>Supabase is not connected, so there are no questions to show.</p>}
      {failure && <div className="setup"><p><strong>The questions could not be read:</strong> {failure}</p></div>}
      {supabase && !failure && !predictions.length && <p>No question is ready yet. Check back soon.</p>}
      {predictions.length > 0 && <RegisterToPlay path="/what-happens-next"><WhatHappensNextGame predictions={predictions} /></RegisterToPlay>}
    </main>
  );
}
