/**
 * One game's edit page (PP-50): fix a drafted game's wording before publishing.
 * A draft or approved game gets the form; a published or retired one shows its
 * contents read-only with "Unpublish it first to edit it." Sign-in is checked
 * in src/proxy.js and ../../gate.jsx; Save and Publish check it again.
 */
import Link from "next/link";
import { formatStoryTime } from "@/lib/storyTime";
import {
  getGame, summarizeGame, actionsFor, editShape, canEdit, NOT_EDITABLE_MESSAGE, TYPE_LABELS, STATUS_LABELS,
} from "@/lib/adminGames";
import { adminGate } from "../../gate";
import GameButtons from "../GameButtons";
import EditGameForm from "./EditGameForm";

export const dynamic = "force-dynamic";

export default async function AdminGame({ params }) {
  const { refused, supabase } = await adminGate({ page: "games", what: "see the games" });
  if (refused) return refused;
  const { id } = await params;
  const res = await getGame(supabase, id);
  const back = <p><Link href="/admin/games">← All games</Link></p>;
  if (res.error) return <>{back}<p><strong>Could not read the game:</strong> {res.error}</p></>;
  if (res.missing) return <>{back}<h1>No such game.</h1></>;

  const g = res.game;
  const { title } = summarizeGame(g);
  const shape = editShape(g);
  const editable = canEdit(g.status);
  const story = g.story;
  return (
    <>
      {back}
      <h1>{title}</h1>
      <div className="meta">
        <span className="chip">Game {g.id}</span>
        <span className="chip">{TYPE_LABELS[g.type] || g.type}</span>
        <span className="chip">{STATUS_LABELS[g.status] || g.status}</span>
        <span>Drafted {formatStoryTime(g.created_at)}</span>
        {g.published_at && <span>Published {formatStoryTime(g.published_at)}</span>}
      </div>
      {story?.title && (
        <p className="sub">From <a href={story.url} target="_blank" rel="noreferrer">{story.title}</a>{story.source ? ` · ${story.source}` : ""}</p>
      )}
      {!shape && <p><strong>This game's contents are not in a shape the editor knows, so it cannot be edited here.</strong></p>}
      {shape && !editable && (
        <>
          <p><strong>{NOT_EDITABLE_MESSAGE}</strong></p>
          <pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(g.payload, null, 2)}</pre>
        </>
      )}
      {shape && editable && <EditGameForm id={g.id} status={g.status} shape={shape} payload={g.payload} />}
      <h3>Publish</h3>
      <GameButtons id={g.id} status={g.status} can={actionsFor(g.status)} approve={g.type === "satire"} />
    </>
  );
}
