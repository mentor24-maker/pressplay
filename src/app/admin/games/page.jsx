/**
 * Admin Games manager (PP-48; the old Know Your City-only list was PP-37): every
 * game of every type and status, filterable, with Publish, Unpublish and Retire.
 * Filters are links that set ?type= and ?status=. Sign-in checked in
 * src/proxy.js and in ../gate.jsx; the buttons' actions check it again.
 */
import Link from "next/link";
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

function href(type, status) {
  const q = new URLSearchParams();
  if (type) q.set("type", type);
  if (status) q.set("status", status);
  const s = q.toString();
  return s ? `/admin/games?${s}` : "/admin/games";
}

function Filter({ label, values, labels, current, make }) {
  return (
    <p>
      <strong>{label}:</strong>{" "}
      <Link href={make(null)} style={{ fontWeight: current ? "normal" : "bold" }}>All</Link>
      {values.map((v) => (
        <span key={v}> · <Link href={make(v)} style={{ fontWeight: current === v ? "bold" : "normal" }}>{labels[v]}</Link></span>
      ))}
    </p>
  );
}

export default async function AdminGames({ searchParams }) {
  const { refused, supabase } = await adminGate({ page: "games", what: "see the games" });
  if (refused) return refused;

  const params = (await searchParams) || {};
  const type = cleanFilter(params.type, GAME_TYPES);
  const status = cleanFilter(params.status, GAME_STATUSES);
  const res = await listGames(supabase, { type, status });

  return (
    <>
      <TitleRow title="Games" note="Every game the drafters have written. Only published games are public.">
        <Link href="/admin/games/new" className="btn btn-primary">New Game</Link>
      </TitleRow>
      <DraftNowButtons drafters={STAFF_DRAFTERS} />
      <Filter label="Type" values={GAME_TYPES} labels={TYPE_LABELS} current={type} make={(v) => href(v, status)} />
      <Filter label="Status" values={GAME_STATUSES} labels={STATUS_LABELS} current={status} make={(v) => href(type, v)} />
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
            <h3 style={{ margin: "0 0 4px" }}><Link href={`/admin/games/${g.id}`}>{title}</Link></h3>
            <p className="sub" style={{ margin: "0 0 8px" }}>{preview}</p>
            {story?.title && (
              <p className="sub" style={{ margin: "0 0 8px" }}>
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
              <p className="sub" style={{ margin: "0 0 8px" }}>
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
