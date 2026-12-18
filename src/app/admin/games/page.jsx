/**
 * Admin Games (PP-37, moved here by PP-44): the drafted Know Your City quizzes,
 * each with an Approve button (src/app/admin/actions.js). A drafted quiz is
 * never shown until approved. Sign-in checked in src/proxy.js and in ../gate.jsx.
 */
import { formatStoryTime } from "@/lib/storyTime";
import { draftKnowYourCity, PAGE_PATH } from "@/lib/knowYourCity";
import { adminGate } from "../gate";
import { approveQuiz } from "../actions";

export const dynamic = "force-dynamic";

export default async function AdminGames() {
  const { refused, supabase } = await adminGate({ page: "games", what: "see the drafts" });
  if (refused) return refused;

  let drafts = [];
  let draftsError = null;
  try { drafts = await draftKnowYourCity(supabase); } catch (err) { draftsError = err.message; }
  return (
    <>
      <h2>Know Your City drafts</h2>
      <p className="sub">
        A drafted quiz is never shown until you approve it. Approving puts it on <a href={PAGE_PATH}>{PAGE_PATH}</a>.
      </p>
      {draftsError && <p><strong>Could not read the drafts:</strong> {draftsError}</p>}
      {!draftsError && !drafts.length && <p className="sub">No drafts waiting.</p>}
      {drafts.map((g) => (
        <article className="story" key={g.id}>
          <div className="meta"><span className="chip">Draft {g.id}</span><span>{formatStoryTime(g.created_at)}</span></div>
          <ol style={{ margin: "0 0 12px 20px" }}>
            {g.payload.questions.map((q, i) => (
              <li key={i}>
                {q.question}
                <ul style={{ margin: "0 0 6px 18px", color: "#5A6690", fontSize: 14 }}>
                  {q.options.map((o, j) => <li key={j}>{j === q.answer ? <strong>{o} (answer)</strong> : o}</li>)}
                </ul>
              </li>
            ))}
          </ol>
          <form action={approveQuiz}>
            <input type="hidden" name="id" value={g.id} />
            <button type="submit" className="btn">Approve and publish</button>
          </form>
        </article>
      ))}
    </>
  );
}
