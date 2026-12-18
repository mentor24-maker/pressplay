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
import { publishAction, unpublishAction, retireAction } from "./actions";
import ConfirmButton from "./ConfirmButton";

export const dynamic = "force-dynamic";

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
      <h1>Games</h1>
      <p className="sub">Every game the drafters have written. Only published games are public.</p>
      <Filter label="Type" values={GAME_TYPES} labels={TYPE_LABELS} current={type} make={(v) => href(v, status)} />
      <Filter label="Status" values={GAME_STATUSES} labels={STATUS_LABELS} current={status} make={(v) => href(type, v)} />
      {res.error && <p><strong>Could not read the games:</strong> {res.error}</p>}
      {!res.error && !res.rows.length && <p className="sub">No games match.</p>}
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
            <h3 style={{ margin: "0 0 4px" }}>{title}</h3>
            <p className="sub" style={{ margin: "0 0 8px" }}>{preview}</p>
            {story?.title && (
              <p className="sub" style={{ margin: "0 0 8px" }}>
                From <a href={story.url} target="_blank" rel="noreferrer">{story.title}</a>{story.source ? ` · ${story.source}` : ""}
              </p>
            )}
            <div style={{ display: "flex", gap: 8 }}>
              {can.publish && (
                <form action={publishAction}>
                  <input type="hidden" name="id" value={g.id} />
                  <input type="hidden" name="status" value={g.status} />
                  <button type="submit" className="btn">Publish</button>
                </form>
              )}
              {can.unpublish && (
                <form action={unpublishAction}>
                  <input type="hidden" name="id" value={g.id} />
                  <input type="hidden" name="status" value={g.status} />
                  <ConfirmButton message="Unpublish this game? It leaves the public site.">Unpublish</ConfirmButton>
                </form>
              )}
              {can.retire && (
                <form action={retireAction}>
                  <input type="hidden" name="id" value={g.id} />
                  <input type="hidden" name="status" value={g.status} />
                  <ConfirmButton message="Retire this game? It leaves the public site for good.">Retire</ConfirmButton>
                </form>
              )}
            </div>
          </article>
        );
      })}
    </>
  );
}
