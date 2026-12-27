/**
 * PressPlay Today — the Games page (PP-40).
 *
 * Every game, with its picture, one line on how to play and a Play button to
 * its page in this app. A game with no page yet shows "Coming soon". The list
 * is src/lib/games.js, the same one the home page uses.
 */
import Link from "next/link";
import { GAMES } from "@/lib/games";

export const metadata = { title: "Games — PressPlay Today" };

export default function GamesPage() {
  return (
    <main className="wrap">
      <h1>Games</h1>
      <p className="sub">Short, daily and built from the news. Pick one and play.</p>
      <div className="gamelist">
        {GAMES.map((g) => (
          <article key={g.slug} className="gamerow" style={{ "--game": g.color, "--game-ink": g.ink }}>
            <div className="gcimg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={g.image} alt="" loading="lazy" />
            </div>
            <div className="gcbody">
              <p className="gckick">{g.kicker}</p>
              <h2>{g.title}</h2>
              <p>{g.how}</p>
              {g.href ? (
                <Link className="gcplay" href={g.href}>Play</Link>
              ) : (
                <span className="gcplay soon">Coming soon</span>
              )}
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
