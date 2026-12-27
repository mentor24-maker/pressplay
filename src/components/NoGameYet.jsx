/** What a game's page shows when nothing is published for it (PP-93). */
import Link from "next/link";

export default function NoGameYet({ children }) {
  return (
    <div className="story game">
      <h3>{children}</h3>
      <p style={{ marginTop: 12 }}><Link className="btn" href="/games">See the other games</Link></p>
    </div>
  );
}
