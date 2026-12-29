/**
 * One game's edit page (PP-50): fix a drafted game's wording before publishing.
 * A draft or approved game gets the form; a published or retired one shows its
 * contents read-only with "Unpublish it first to edit it." Sign-in is checked
 * in src/proxy.js and ../../gate.jsx; Save and Publish check it again.
 */
import { formatStoryTime } from "@/lib/storyTime";
import {
  getGame, summarizeGame, actionsFor, editShape, canEdit, NOT_EDITABLE_MESSAGE, TYPE_LABELS, STATUS_LABELS,
} from "@/lib/adminGames";
import { adminGate } from "../../gate";
import GameButtons from "../GameButtons";
import EditGameForm from "./EditGameForm";
import { UnsavedProvider } from "./UnsavedGuard";
import { previewFor } from "@/lib/gamePreview";
import KnowYourCityGame from "../../../know-your-city/KnowYourCityGame";
import FactFictionSatireGame from "../../../fact-fiction-satire/FactFictionSatireGame";
import WhatHappensNextGame from "../../../what-happens-next/WhatHappensNextGame";
import TitleRow from "../../TitleRow";
import RateGame from "./RateGame";
import { kindOf, itemsToRate } from "@/lib/gameFeedback";
import { lessonsUsedBy } from "@/lib/gameLessons";
import { schemaHint } from "@/lib/schemaHint";

export const dynamic = "force-dynamic";
// The fifth new rating or edit updates the AI's lessons after the page has answered; that call can take up to 200 seconds.
export const maxDuration = 300;

/** What the "Rate This Game" section shows: null for a game the AI did not write, { error } when the feedback cannot be read (the rest of the page still works). */
async function ratingFor(supabase, newsroomId, game, userId) {
  // Another newsroom's game shows no ratings and no lessons used (PP-126).
  const kind = game.created_by === "ai" && game.newsroom_id === newsroomId ? kindOf(game) : null;
  if (!kind) return null;
  try {
    const [items, lessons] = await Promise.all([itemsToRate(supabase, newsroomId, game, userId), lessonsUsedBy(supabase, newsroomId, game.id)]);
    return { kind, items, lessons };
  } catch (e) {
    return { error: schemaHint(e) || e.message };
  }
}

export default async function AdminGame({ params }) {
  const { refused, supabase, userId, newsroomId } = await adminGate({ page: "games", what: "see the games" });
  if (refused) return refused;
  const { id } = await params;
  const res = await getGame(supabase, id, newsroomId);
  const back = <TitleRow title="Game" trail={[["Games", "/admin/games"], ["Game"]]} />;
  if (res.error) return <>{back}<p><strong>Could not read the game:</strong> {res.error}</p></>;
  if (res.missing) return <TitleRow title="No Such Game" trail={[["Games", "/admin/games"], ["No Such Game"]]} />;

  const g = res.game;
  const { title } = summarizeGame(g);
  const shape = editShape(g);
  const editable = canEdit(g.status);
  const story = g.story;
  const preview = previewFor(g);
  const rating = await ratingFor(supabase, newsroomId, g, userId);
  return (
    <UnsavedProvider>
      <TitleRow title={title} trail={[["Games", "/admin/games"], [`Game ${g.id}`]]} />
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
          <pre className="json-dump">{JSON.stringify(g.payload, null, 2)}</pre>
        </>
      )}
      {shape && editable && <EditGameForm id={g.id} status={g.status} shape={shape} payload={g.payload} />}
      <h3>Preview as a Player</h3>
      <p className="sub">This is the saved game, played the way a reader sees it. Nothing you do here is saved.{shape && editable ? " Save your changes to see them here." : ""}</p>
      <div className="public-look">
        {preview.player === null && <p>{preview.reason}</p>}
        {preview.player === "quiz" && <KnowYourCityGame key={JSON.stringify(g.payload)} {...preview.props} />}
        {preview.player === "round" && <FactFictionSatireGame key={JSON.stringify(g.payload)} {...preview.props} />}
        {preview.player === "predict" && <WhatHappensNextGame key={JSON.stringify(g.payload)} {...preview.props} />}
      </div>
      {rating && (
        <>
          <h3 id="rate" className="rate-heading">Rate This Game</h3>
          {rating.error ? <p><strong>Could not read the ratings:</strong> {rating.error}</p> : <RateGame id={g.id} {...rating} />}
        </>
      )}
      <h3>Publish</h3>
      <GameButtons id={g.id} title={title} status={g.status} can={actionsFor(g.status)} approve={g.type === "satire"} />
    </UnsavedProvider>
  );
}
