/** The band at the top of a game's page (PP-93): the game's own colour, name and artwork, from src/lib/games.js. */
import { GAMES } from "@/lib/games";

export default function GameHeader({ slug, children }) {
  const g = GAMES.find((x) => x.slug === slug);
  return (
    <header className="gameband" style={{ "--game": g.color, "--game-ink": g.ink }}>
      <div className="gbtext">
        <h1>{g.title}</h1>
        <p>{children}</p>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={g.image} alt="" />
    </header>
  );
}
