/** One game's lessons (PP-111): what the AI has learned from staff, and a box to teach it directly. Sign-in is checked in src/proxy.js and ../../gate.jsx. */
import { formatStoryTime } from "@/lib/storyTime";
import { isKind, kindLabel, recentFeedback, scoreOf, scoreLine, SCORE_WINDOW } from "@/lib/gameFeedback";
import { listLessons, lastRefresh, newFeedbackCount, REFRESH_EVERY, MAX_USED } from "@/lib/gameLessons";
import { schemaHint } from "@/lib/schemaHint";
import { adminGate } from "../../gate";
import TitleRow from "../../TitleRow";
import { Lesson, AddLessonForm, RefreshButton } from "../LessonForms";

export const dynamic = "force-dynamic";
// Updating the lessons waits for the AI, up to 200 seconds.
export const maxDuration = 300;

async function load(supabase, newsroomId, kind) {
  try {
    const [rows, lessons, last, fresh] = await Promise.all([recentFeedback(supabase, newsroomId, kind, SCORE_WINDOW * 4), listLessons(supabase, newsroomId, kind), lastRefresh(supabase, newsroomId, kind), newFeedbackCount(supabase, newsroomId, kind)]);
    return { rows, lessons, last, fresh };
  } catch (e) {
    return { error: schemaHint(e) || e.message };
  }
}

/** When the lessons last changed, and what has come in since. */
function progress({ last, fresh }) {
  const since = `${fresh} new ${fresh === 1 ? "piece" : "pieces"} of feedback since`;
  const rule = `They update by themselves after every ${REFRESH_EVERY}.`;
  if (!last) return `${fresh} ${fresh === 1 ? "piece" : "pieces"} of feedback so far. The first lessons come after ${REFRESH_EVERY}.`;
  const when = formatStoryTime(last.at);
  if (last.outcome === "written") return `Lessons last updated ${when}; ${since}. ${rule}`;
  if (last.outcome === "booked") return `An update started ${when}. If it has been more than five minutes, it did not finish; press Update Lessons Now.`;
  if (last.outcome === "over_cap") return `The update on ${when} did not run: the month's AI budget is used up. Lessons you write yourself still work.`;
  return `The update on ${when} did not work. Press Update Lessons Now to try again.`;
}

export default async function TrainKind({ params }) {
  const { refused, supabase, newsroomId } = await adminGate({ page: "train", what: "train the AI" });
  if (refused) return refused;
  const { kind } = await params;
  if (!isKind(kind)) return <TitleRow title="No Such Game" trail={[["Train the AI", "/admin/train"], ["No Such Game"]]} />;
  const label = kindLabel(kind);
  const { error, rows, lessons, ...state } = await load(supabase, newsroomId, kind);
  return (
    <>
      <TitleRow title={label} trail={[["Train the AI", "/admin/train"], [label]]}>
        {!error && rows.length > 0 && <RefreshButton kind={kind} label={label} />}
      </TitleRow>
      {error ? <p><strong>Could not read the lessons:</strong> {error}</p> : (
        <>
          <p>{scoreLine(scoreOf(rows))}</p>
          <p className="sub">{progress(state)}</p>
          <h3>Lessons the AI Follows</h3>
          {lessons.length === 0 ? <p>None yet. Rate a few games, or write the first one below.</p> : (
            <ul className="rate-list">{lessons.map((l) => <Lesson key={l.id} lesson={l} />)}</ul>
          )}
          {lessons.filter((l) => l.enabled).length > MAX_USED && <p><strong>More than {MAX_USED} lessons are on.</strong> The AI follows {MAX_USED} at a time, your own first. Turn some off to choose which.</p>}
          <h3>Teach It Yourself</h3>
          <AddLessonForm kind={kind} label={label} />
        </>
      )}
    </>
  );
}
