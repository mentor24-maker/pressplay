/**
 * PressPlay Today — what a newspaper would see about its game (PP-90).
 *
 * Two reports in the same layout: the REAL count from the sample article page,
 * and an example month whose figures are invented and labelled so. A failed
 * read says so; it never shows zeros. Unlisted, like the article page.
 */
import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { readReport, EXAMPLE_REPORT } from "@/lib/gameEvents";
import { PAPER, GAME_NAME, GAME_KEY } from "@/lib/newspaperDemo";
import { serif } from "../serif";
import Report from "./Report";
import "../demo.css";

export const dynamic = "force-dynamic"; // a visitor who just played should see their play

export const metadata = {
  title: `${GAME_NAME} results — sample page by PressPlay`,
  description: "What a newspaper would see about a PressPlay game.",
  robots: { index: false, follow: false },
};

async function load() {
  const supabase = supabaseAdmin();
  if (!supabase) return { error: "the database is not connected" };
  return readReport(supabase, GAME_KEY).catch((e) => ({ error: e.message }));
}

export default async function NewspaperResults() {
  const { report, error } = await load();
  if (error) console.error(`The sample newspaper's results could not be read: ${error}`);
  return (
    <div className={`paperdemo ${serif.variable}`}>
      <p className="pd-notice">Sample page by PressPlay. This newspaper is made up.</p>
      <main className="pr-page">
        <p className="pd-section">{PAPER}</p>
        <h1>{GAME_NAME} results</h1>
        <p className="pd-deck">What an editor would see: who played, who came back, and who went back to the reporting.</p>

        <section aria-labelledby="pr-real">
          <h2 id="pr-real">Real count: our sample page</h2>
          <p className="pr-note">The last 30 days on the <Link href="/newspaper-demo">sample article page</Link>. Play its quiz, then reload this page to see your play counted.</p>
          {error && <p className="pr-empty">The real count can’t be read right now. Try again in a few minutes.</p>}
          {report && report.readers + report.players === 0 && <p className="pr-empty">Nobody has opened the sample page yet.</p>}
          {report && report.readers + report.players > 0 && <Report report={report} name="our sample page" />}
          {report?.hitLimit && <p className="pr-note">On at least one day the counter reached its daily limit, so the true numbers are higher.</p>}
        </section>

        <section className="pr-example" aria-labelledby="pr-example">
          <p className="pr-label">Invented figures</p>
          <h2 id="pr-example">Example: a month at a local paper</h2>
          <p className="pr-note">We made these numbers up to show how the report reads with more players. They are not results from a newspaper, and not a forecast.</p>
          <Report report={EXAMPLE_REPORT} name="the invented example month" />
        </section>

        <section aria-labelledby="pr-how">
          <h2 id="pr-how">How readers are counted</h2>
          <ul>
            <li>Each browser gets a random number, so one person is counted once however often they play. Someone who uses both a phone and a laptop counts as two.</li>
            <li>“Came back” means the same browser played on more than one day.</li>
            <li>No name, email address or account is stored. Browsers that send a “do not track me” signal (Global Privacy Control) are left out.</li>
          </ul>
        </section>
      </main>
    </div>
  );
}
