/**
 * PressPlay Today — admin Newsletter Draft (PP-98).
 *
 * Turns today's saved Today's Five into an email draft staff copy into their
 * own mail service. Read-only: nothing is written or sent. The sign-in check
 * runs in src/proxy.js and again in ./../gate.jsx (page key "newsletter").
 */
import Link from "next/link";
import { adminGate } from "../gate";
import { mountainDay, readPicks } from "@/lib/adminTodaysFive";
import { orderStories, defaultSubject, defaultIntro } from "@/lib/newsletterDraft";

import NewsletterDraft from "./NewsletterDraft";
import TitleRow from "../TitleRow";

export const dynamic = "force-dynamic";

export default async function NewsletterPage() {
  const gate = await adminGate({ page: "newsletter", what: "write the newsletter draft" });
  if (gate.refused) return gate.refused;
  const { supabase } = gate;

  const day = mountainDay(new Date());
  const saved = await readPicks(supabase, day);
  if (saved.error) return <><TitleRow title="Newsletter Draft" /><p role="alert"><strong>{saved.error}</strong></p></>;

  if (!saved.picks.length) {
    return (
      <>
        <TitleRow title="Newsletter Draft" note={`Nothing is saved for today (${day}) yet.`} />
        <p>There is no Today&apos;s Five for today, so there is no draft. <Link href="/admin/today">Pick today&apos;s five</Link> first.</p>
      </>
    );
  }

  const found = await supabase.from("stories").select("guid,title,url,source,snippet,hidden_at").in("guid", saved.picks.map((p) => p.story_guid));
  if (found.error) return <><TitleRow title="Newsletter Draft" /><p role="alert"><strong>Could not read the picked stories: {found.error.message || "unknown error"}</strong></p></>;

  const { stories, leftOut } = orderStories(saved.picks, found.data || []);
  return (
    <>
      <TitleRow title="Newsletter Draft" note={`Built from the ${saved.picks.length} stories saved for today (${day}); PressPlay sends nothing.`} />
      {leftOut > 0 && (
        <p role="status">
          {leftOut} picked {leftOut === 1 ? "story was" : "stories were"} left out because {leftOut === 1 ? "it is" : "they are"} hidden. <Link href="/admin/today">Open Today&apos;s Five</Link> to choose another.
        </p>
      )}
      {stories.length ? (
        <NewsletterDraft stories={stories} initialSubject={defaultSubject(stories)} initialIntro={defaultIntro(day, stories.length)} />
      ) : (
        <p>Every story picked for today is hidden, so there is no draft. <Link href="/admin/today">Pick today&apos;s five</Link> again.</p>
      )}
    </>
  );
}
