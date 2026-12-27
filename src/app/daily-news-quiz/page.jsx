/**
 * PressPlay Today — the Daily News Quiz page (PP-43).
 *
 * Plays the newest quiz staff have published from /admin/games, in the same
 * player as Know Your City. A draft is never shown. Under the standard header
 * from src/app/layout.jsx.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { latestDailyNewsQuiz } from "@/lib/dailyNewsQuiz";
import KnowYourCityGame from "../know-your-city/KnowYourCityGame";
import RegisterToPlay from "@/components/RegisterToPlay";
import GameHeader from "@/components/GameHeader";
import NoGameYet from "@/components/NoGameYet";

export const revalidate = 300; // re-render at most every 5 minutes
export const metadata = { title: "Daily News Quiz — PressPlay Today" };

export default async function DailyNewsQuiz() {
  const supabase = supabaseAdmin();
  let quiz = null;
  let failure = null;
  if (supabase) {
    try { quiz = await latestDailyNewsQuiz(supabase); } catch (err) { failure = err.message; }
  }

  return (
    <main className="wrap gamepage">
      <GameHeader slug="daily-news-quiz">Questions on the day&apos;s top national stories. Every answer links back to the story it came from.</GameHeader>
      {!supabase && <p>Supabase is not connected, so there is no quiz to show.</p>}
      {failure && <div className="setup"><p><strong>The quiz could not be read:</strong> {failure}</p></div>}
      {supabase && !failure && !quiz && <NoGameYet>No quiz is ready yet. Check back soon.</NoGameYet>}
      {quiz && <RegisterToPlay path="/daily-news-quiz"><KnowYourCityGame questions={quiz.questions} name="Daily News Quiz" /></RegisterToPlay>}
    </main>
  );
}
