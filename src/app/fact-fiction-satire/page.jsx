/**
 * PressPlay Today — the Fact, Fiction, or Satire page (PP-41).
 *
 * Plays the newest round staff have published from /admin/games. A draft is
 * never shown. Under the standard header from src/app/layout.jsx.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { latestFactFictionSatire } from "@/lib/factFictionSatire";
import FactFictionSatireGame from "./FactFictionSatireGame";
import RegisterToPlay from "@/components/RegisterToPlay";
import GameHeader from "@/components/GameHeader";
import NoGameYet from "@/components/NoGameYet";

export const revalidate = 300; // re-render at most every 5 minutes
export const metadata = { title: "Fact, Fiction, or Satire — PressPlay Today" };

export default async function FactFictionSatire() {
  const supabase = supabaseAdmin();
  let round = null;
  let failure = null;
  if (supabase) {
    try { round = await latestFactFictionSatire(supabase); } catch (err) { failure = err.message; }
  }

  return (
    <main className="wrap gamepage">
      <GameHeader slug="fact-fiction-satire">Real headline, made-up story, or a joke? Make the call, then see why.</GameHeader>
      {!supabase && <p>Supabase is not connected, so there is no round to show.</p>}
      {failure && <div className="setup"><p><strong>The round could not be read:</strong> {failure}</p></div>}
      {supabase && !failure && !round && <NoGameYet>No round is ready yet. Check back soon.</NoGameYet>}
      {round && <RegisterToPlay path="/fact-fiction-satire"><FactFictionSatireGame headlines={round.headlines} /></RegisterToPlay>}
    </main>
  );
}
