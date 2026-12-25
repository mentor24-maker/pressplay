/**
 * PressPlay Today — admin Today's Five (PP-52).
 *
 * An editor picks today's five stories from the `top` stories of the last 48
 * hours and saves them to `todays_five`. The sign-in check runs in
 * src/proxy.js and again in ./../gate.jsx (page key "today"); the save itself
 * is in ./actions.js.
 */
import { adminGate } from "../gate";
import { PICK_MAX_AGE_HOURS, SLOTS } from "@/lib/todaysFive";
import { mountainDay, readPicks, agoLabel } from "@/lib/adminTodaysFive";

import PicksForm from "./PicksForm";
import TitleRow from "../TitleRow";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const gate = await adminGate({ page: "today", what: "pick Today's Five" });
  if (gate.refused) return gate.refused;
  const { supabase } = gate;

  const now = Date.now();
  const since = new Date(now - PICK_MAX_AGE_HOURS * 36e5).toISOString();
  const day = mountainDay(new Date(now));
  const [recent, saved] = await Promise.all([
    supabase.from("stories").select("guid,title,source,published_at").eq("category", "top").is("hidden_at", null).gte("published_at", since).order("published_at", { ascending: false }).limit(150),
    readPicks(supabase, day),
  ]);
  if (recent.error) return <><TitleRow title="Today's Five" /><p role="alert"><strong>Could not read the stories: {recent.error.message}</strong></p></>;
  if (saved.error) return <><TitleRow title="Today's Five" /><p role="alert"><strong>{saved.error}</strong></p></>;

  let stories = recent.data || [];
  // A saved pick that has since aged out of the list must still show in its slot.
  const missing = saved.picks.map((p) => p.story_guid).filter((g) => !stories.some((s) => s.guid === g));
  if (missing.length) {
    const extra = await supabase.from("stories").select("guid,title,source,published_at").in("guid", missing);
    if (extra.error) return <><TitleRow title="Today's Five" /><p role="alert"><strong>Could not read the saved stories: {extra.error.message}</strong></p></>;
    stories = [...stories, ...(extra.data || [])];
  }
  const options = stories.map((s) => ({ guid: s.guid, title: s.title, source: s.source, ago: agoLabel(s.published_at, now) }));
  const bySlot = new Map(saved.picks.map((p) => [p.slot, p.story_guid]));
  const initial = Array.from({ length: SLOTS }, (_, i) => bySlot.get(i + 1) || "");

  return (
    <>
      <TitleRow
        title="Today's Five"
        note={`Choose a story for each of the five slots; a story can be picked once. ${saved.picks.length ? `Today (${day}) has ${saved.picks.length} saved.` : `Nothing is saved for today (${day}) yet.`}`}
      />
      <PicksForm stories={options} initial={initial} />
    </>
  );
}
