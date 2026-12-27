import Link from "next/link";
import { GAMES } from "@/lib/games";

// "Make curiosity a habit": one card per game. A game with no page yet shows
// "Coming soon" instead of a link.
export default function GameCards() {
  return (
    <div className="gamecards">
      {GAMES.map((g) => {
        const inner = (
          <>
            <div className="gcimg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={g.image} alt="" loading="lazy" />
            </div>
            <div className="gcbody">
              <p className="gckick">{g.kicker}</p>
              <h3>{g.title}</h3>
              <p>{g.blurb}</p>
              <span className="gccta">{g.href ? "Let’s play →" : "Coming soon"}</span>
            </div>
          </>
        );
        return g.href ? (
          <Link key={g.slug} href={g.href} className="gamecard" style={{ "--game": g.color, "--game-ink": g.ink }}>{inner}</Link>
        ) : (
          <div key={g.slug} className="gamecard soon" style={{ "--game": g.color, "--game-ink": g.ink }}>{inner}</div>
        );
      })}
    </div>
  );
}
