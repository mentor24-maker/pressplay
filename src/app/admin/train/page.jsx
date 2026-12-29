/**
 * Train the AI (PP-111): how well the AI is doing on each game, by staff's own
 * ratings, and the games still waiting for one. Each game opens to its lessons.
 * Sign-in is checked in src/proxy.js and ../gate.jsx.
 */
import Link from "next/link";
import { formatStoryTime } from "@/lib/storyTime";
import { STATUS_LABELS } from "@/lib/adminGames";
import { GAME_KINDS, kindLabel, recentFeedback, scoreOf, scoreLine, gamesToRate, SCORE_WINDOW } from "@/lib/gameFeedback";
import { listLessons, lessonsInUse } from "@/lib/gameLessons";
import { schemaHint } from "@/lib/schemaHint";
import { adminGate } from "../gate";
import TitleRow from "../TitleRow";

export const dynamic = "force-dynamic";

/** Edits share the list with ratings, so more than two windows are read to fill both. */
const READ = SCORE_WINDOW * 4;

async function load(supabase, userId, newsroomId) {
  try {
    const [waiting, ...games] = await Promise.all([
      gamesToRate(supabase, newsroomId, userId),
      ...GAME_KINDS.map(async (k) => {
        const [rows, lessons] = await Promise.all([recentFeedback(supabase, newsroomId, k.name, READ), listLessons(supabase, newsroomId, k.name)]);
        return { ...k, score: scoreLine(scoreOf(rows)), lessons: lessonsInUse(lessons).length };
      }),
    ]);
    return { waiting, games };
  } catch (e) {
    return { error: schemaHint(e) || e.message };
  }
}

export default async function TrainPage() {
  const { refused, supabase, userId, newsroomId } = await adminGate({ page: "train", what: "train the AI" });
  if (refused) return refused;
  const { error, waiting, games } = await load(supabase, userId, newsroomId);
  return (
    <>
      <TitleRow title="Train the AI" note="Rate the games the AI drafts, and it follows what it learns in the next ones." />
      {error ? <p><strong>Could not read the feedback:</strong> {error}</p> : (
        <div className="pod-grid">
          <section className="pod">
            <h2>Waiting for Your Rating</h2>
            {waiting.length === 0 ? <p>You have rated every recent game.</p> : (
              <ul className="pod-list">
                {waiting.map((g) => (
                  <li key={g.id}>
                    <Link href={`/admin/games/${g.id}#rate`}>{kindLabel(g.kind)}, game {g.id}</Link>
                    <span className="pod-state">{STATUS_LABELS[g.status] || g.status}</span>
                    <span className="pod-detail">Drafted {formatStoryTime(g.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="pod">
            <h2>What It Has Learned</h2>
            <ul className="pod-list">
              {games.map((g) => (
                <li key={g.name}>
                  <Link href={`/admin/train/${g.name}`}>{g.label}</Link>
                  <span className="pod-state">{g.lessons} {g.lessons === 1 ? "lesson" : "lessons"} on</span>
                  <span className="pod-detail">{g.score}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
