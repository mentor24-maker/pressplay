/**
 * PressPlay Today — the community events calendar (PP-100), at /events.
 *
 * Approved events from the start of today (Mountain time) on, soonest first,
 * under a heading for each day, with a form for anyone to send one in. An event
 * stays through the end of its Mountain-time day; the list is worked out fresh
 * on every visit, so nobody tidies it. Reads with the PUBLIC key, so the
 * database itself returns approved events only. A failed read says so, never
 * "no events". What people typed is shown as plain text.
 */
import { createClient } from "@supabase/supabase-js";
import { dayHeading, groupByDay, listUpcoming, safeLink, timeOfDay } from "@/lib/communityEvents";
import EventForm from "./EventForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Events — PressPlay Today" };

function publicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function load() {
  const supabase = publicClient();
  if (!supabase) return { error: true };
  const res = await listUpcoming(supabase).catch(() => ({ error: true }));
  if (res.error) { console.error("The community events could not be read."); return { error: true }; }
  return { groups: groupByDay(res.rows) };
}

export default async function EventsPage() {
  const { groups, error } = await load();
  return (
    <main className="wrap">
      <h1>Events</h1>
      <p className="sub">Upcoming local events, soonest first. All days and times are Mountain time.</p>
      {error && <p role="alert"><strong>The events could not be loaded right now. Please try again soon.</strong></p>}
      {groups && !groups.length && <p>No events are listed yet. Know of one? Send it in with the form below.</p>}
      {groups && groups.map((g) => (
        <section key={g.day} className="eventday" aria-labelledby={`day-${g.day}`}>
          <h2 id={`day-${g.day}`}>{dayHeading(g.day)}</h2>
          <ul className="eventlist">
            {g.events.map((e) => {
              const href = safeLink(e.link);
              return (
                <li key={e.id}>
                  <h3>{e.title}</h3>
                  <p className="eventmeta">{timeOfDay(e.starts_at)} Mountain time &middot; {e.place}</p>
                  <p style={{ whiteSpace: "pre-line" }}>{e.description}</p>
                  {href && <p><a href={href} target="_blank" rel="nofollow noopener noreferrer">{href}</a></p>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <h2>Send in an Event</h2>
      <p className="sub">Staff will look at it before it appears on the calendar.</p>
      <EventForm preview={process.env.VERCEL_ENV === "preview"} />
    </main>
  );
}
