/**
 * PressPlay Today — a sample newspaper article with a game under it (PP-89).
 *
 * What a newspaper editor is shown first: the real quiz component inside a
 * paper's own page, playable without an account. The paper is fictional and
 * the page says so. demo.css gives it its own look and hides PressPlay's
 * header and footer here only. Not in the menu, and kept out of search.
 */
import Link from "next/link";
import KnowYourCityGame from "../know-your-city/KnowYourCityGame";
import RecordView from "@/components/recordGameEvent";
import { PAPER, GAME_NAME, GAME_KEY, STORY, QUESTIONS } from "@/lib/newspaperDemo";
import { serif } from "./serif";
import "./demo.css";

export const metadata = {
  title: `${STORY.headline} — sample page by PressPlay`,
  description: "A sample newspaper page with a PressPlay game under the story.",
  robots: { index: false, follow: false },
};

// `proof` is for the test only; the browser does not need it.
const questions = QUESTIONS.map(({ proof, ...q }) => q);

export default function NewspaperDemo() {
  return (
    <div className={`paperdemo ${serif.variable}`}>
      <RecordView game={GAME_KEY} />
      <p className="pd-notice">Sample page by PressPlay. This newspaper, its town and its story are made up.</p>
      <div className="pd-masthead">
        <p className="pd-name">{PAPER}</p>
        <p className="pd-sections"><span>News</span><span className="on">Community</span><span>Sports</span><span>Business</span><span>Opinion</span></p>
      </div>
      <main className="pd-page">
        <article>
          <p className="pd-section">{STORY.section}</p>
          <h1>{STORY.headline}</h1>
          <p className="pd-deck">{STORY.deck}</p>
          <p className="pd-byline">{STORY.byline}</p>
          {STORY.paragraphs.map((p) => <p key={p.id} id={p.id} className="pd-text">{p.text} <a className="pd-back" href="#courier-quiz">Back to the quiz</a></p>)}
        </article>
        <section className="pd-game" id="courier-quiz" aria-labelledby="pd-game-title">
          <h2 id="pd-game-title">{GAME_NAME}: how closely did you read?</h2>
          <p className="pd-gamenote">Five questions on this story. No sign-up needed. Plays are counted anonymously.</p>
          <KnowYourCityGame questions={questions} name={GAME_NAME} track={GAME_KEY} closingLine="That was a sample game about one made-up story." />
        </section>
      </main>
      <aside className="pd-editors" aria-labelledby="pd-editors-title">
        <div>
          <h2 id="pd-editors-title">For editors: how this would work in your paper</h2>
          <ul>
            <li>The questions would come from your own reporting, and each answer would send the reader back to the story.</li>
            <li>AI would draft the game. Your editor would change or approve it, and nothing would be published without that.</li>
            <li>It would carry your name and type, as this one does for the Courier, in colors you choose.</li>
          </ul>
          <p><Link href="/newspaper-demo/results">See the results page: who played, came back and returned to the story</Link></p>
          <p><a href="https://www.pressplay.today/publishers/">Talk to PressPlay about a pilot</a></p>
        </div>
      </aside>
    </div>
  );
}
