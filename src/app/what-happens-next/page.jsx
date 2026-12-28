/**
 * PressPlay Today — the What Happens Next? page (PP-42).
 *
 * Shows the questions staff have published from /admin/games: open ones to
 * pick, answered ones with the real result. A draft is never shown.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { listPredictions, todayMountain } from "@/lib/whatHappensNext";
import { loadRules } from "@/lib/points";
import WhatHappensNextGame from "./WhatHappensNextGame";
import PlayBoard from "@/components/PlayBoard";
import GameHeader from "@/components/GameHeader";
import NoGameYet from "@/components/NoGameYet";

export const revalidate = 300; // re-render at most every 5 minutes
export const metadata = { title: "What Happens Next? — PressPlay Today" };

export default async function WhatHappensNext() {
  const supabase = supabaseAdmin();
  let predictions = [];
  let failure = null;
  let pointsCorrect = null; // the rule's points; null when the rule cannot be read or is switched off
  if (supabase) {
    try { predictions = await listPredictions(supabase, todayMountain()); } catch (err) { failure = err.message; }
    const loaded = await loadRules(supabase).catch(() => ({}));
    const rule = loaded.rules?.correct_prediction;
    if (rule?.enabled && Number.isInteger(rule.points)) pointsCorrect = rule.points;
  }

  return (
    <main className="wrap gamepage">
      <GameHeader slug="what-happens-next">Pick what you think happens next, lock it in, and come back for the result. Correct picks earn points. There are no prizes.</GameHeader>
      {!supabase && <p>Supabase is not connected, so there are no questions to show.</p>}
      {failure && <div className="setup"><p><strong>The questions could not be read:</strong> {failure}</p></div>}
      {supabase && !failure && !predictions.length && <NoGameYet>No question is ready yet. Check back soon.</NoGameYet>}
      {predictions.length > 0 && <PlayBoard path="/what-happens-next"><WhatHappensNextGame predictions={predictions} pointsCorrect={pointsCorrect} /></PlayBoard>}
    </main>
  );
}
