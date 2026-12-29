/**
 * Admin Games manager (PP-48; the old Know Your City-only list was PP-37): every
 * game of every type and status, filterable, with Publish, Unpublish and Retire.
 * Filters are two lists that set ?type= and ?status=. Sign-in checked in
 * src/proxy.js and in ../gate.jsx; the buttons' actions check it again.
 */
import Link from "next/link";
import Form from "next/form";
import { formatStoryTime } from "@/lib/storyTime";
import {
  listGames, summarizeGame, actionsFor, cleanFilter,
  GAME_TYPES, GAME_STATUSES, TYPE_LABELS, STATUS_LABELS,
} from "@/lib/adminGames";
import { adminGate } from "../gate";
import GameButtons from "./GameButtons";
import DraftNowButtons from "./DraftNowButtons";
import { STAFF_DRAFTERS } from "@/lib/drafterCron";
import TitleRow from "../TitleRow";

export const dynamic = "force-dynamic";
// A What Happens Next? run can take up to 270 seconds.
export const maxDuration = 300;

/** Two labelled lists and a Clear button. The choice rides in the page's address (?type= and ?status=), because the dashboard links to it. */
function Filters({ type, status }) {
  const addressKey = `${type || ""}|${status || ""}`;
  return (
    // Next's Form sends the lists by client navigation, so the page is not reloaded and the message strip keeps what it shows (Alphire UX: an error is never lost). Both lists are keyed on the whole address (type and status together), so a pick that was never sent is dropped when Clear changes either value; so Clear and the Back button show what the address says, while the Filter button is never rebuilt and keeps the keyboard focus.
    <Form action="/admin/games" className="table-tools">
      <label className="field-inline">
        <span>Type</span>
        <select name="type" key={addressKey} defaultValue={type || ""}>
          <option value="">All</option>
          {GAME_TYPES.map((v) => <option key={v} value={v}>{TYPE_LABELS[v]}</option>)}
        </select>
      </label>
      <label className="field-inline">
        <span>Status</span>
        <select name="status" key={addressKey} defaultValue={status || ""}>
          <option value="">All</option>
          {GAME_STATUSES.map((v) => <option key={v} value={v}>{STATUS_LABELS[v]}</option>)}
        </select>
      </label>
      <button type="submit" className="btn">Filter</button>
      {(type || status) && <Link href="/admin/games" className="btn">Clear</Link>}
    </Form>
  );
}

export default async function AdminGames({ searchParams }) {
  const { refused, supabase, newsroomId } = await adminGate({ page: "games", what: "see the games" });
  if (refused) return refused;

  const params = (await searchParams) || {};
  const type = cleanFilter(params.type, GAME_TYPES);
  const status = cleanFilter(params.status, GAME_STATUSES);
  const res = await listGames(supabase, { type, status, newsroomId });

  return (
    <>
      <TitleRow title="Games" note="Every game the drafters have written; only published games are public.">
        <Link href="/admin/games/new" className="btn btn-primary">New Game</Link>
      </TitleRow>
      <DraftNowButtons drafters={STAFF_DRAFTERS} />
      <Filters type={type} status={status} />
      {res.error && <p><strong>Could not read the games:</strong> {res.error}</p>}
      {!res.error && !res.rows.length && <p className="sub">No games match these filters. The list holds the games the drafters have written; choose All above to widen it.</p>}
      {(res.rows || []).map((g) => {
        const { title, preview } = summarizeGame(g);
        const can = actionsFor(g.status);
        const story = g.story;
        return (
          <article className="story" key={g.id}>
            <div className="meta">
              <span className="chip">Game {g.id}</span>
              <span className="chip">{TYPE_LABELS[g.type] || g.type}</span>
              <span className="chip">{STATUS_LABELS[g.status] || g.status}</span>
              <span>Drafted {formatStoryTime(g.created_at)}</span>
              {g.published_at && <span>Published {formatStoryTime(g.published_at)}</span>}
            </div>
            <h3><Link href={`/admin/games/${g.id}`}>{title}</Link></h3>
            <p className="sub">{preview}</p>
            {story?.title && (
              <p className="sub">
                From <a href={story.url} target="_blank" rel="noreferrer">{story.title}</a>{story.source ? ` · ${story.source}` : ""}
              </p>
            )}
            {g.type === "satire" && Array.isArray(g.payload?.headlines) && (
              <ul>
                {g.payload.headlines.filter((h) => h && typeof h === "object").map((h, i) => (
                  <li key={i}>
                    {h.headline} — <strong>{h.answer}</strong>
                    {h.needs_editor_check && <em> (invented: read it before approving)</em>}
                  </li>
                ))}
              </ul>
            )}
            {g.type === "predict" && Array.isArray(g.payload?.options) && (
              <p className="sub">
                Options: {g.payload.options.join(" / ")}. Decision due {g.payload.answer_date || "(no date)"}.{" "}
                {Number.isInteger(g.payload.outcome) ? <strong>Result recorded: {g.payload.options[g.payload.outcome]}.</strong> : "No result recorded yet."}
              </p>
            )}
            <GameButtons id={g.id} title={title} status={g.status} can={can} approve={g.type === "satire"}
              predict={g.type === "predict" && Array.isArray(g.payload?.options) ? { options: g.payload.options, outcome: g.payload.outcome, note: g.payload.outcome_note } : null} />
          </article>
        );
      })}
    </>
  );
}
