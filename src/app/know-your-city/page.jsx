/**
 * PressPlay Today — the Know Your City page (PP-37).
 *
 * Plays the newest local quiz an editor has approved on /admin. A draft is
 * never shown. Under the standard header from src/app/layout.jsx.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { latestKnowYourCity } from "@/lib/knowYourCity";
import KnowYourCityGame from "./KnowYourCityGame";
import RegisterToPlay from "@/components/RegisterToPlay";

export const revalidate = 300; // re-render at most every 5 minutes
export const metadata = { title: "Know Your City — PressPlay Today" };

export default async function KnowYourCity() {
  const supabase = supabaseAdmin();
  let quiz = null;
  let failure = null;
  if (supabase) {
    try { quiz = await latestKnowYourCity(supabase); } catch (err) { failure = err.message; }
  }

  return (
    <main className="wrap">
      <h1>Know Your City</h1>
      <p className="sub">A short quiz on today&apos;s Denver news. Every answer links back to the story it came from.</p>
      {!supabase && <p>Supabase is not connected, so there is no quiz to show.</p>}
      {failure && <div className="setup"><p><strong>The quiz could not be read:</strong> {failure}</p></div>}
      {supabase && !failure && !quiz && <p>No quiz is ready yet. Check back soon.</p>}
      {quiz && <RegisterToPlay path="/know-your-city"><KnowYourCityGame questions={quiz.questions} /></RegisterToPlay>}
    </main>
  );
}
