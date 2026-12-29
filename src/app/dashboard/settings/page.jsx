/**
 * PressPlay Today — a player's settings (PP-130): the display name, and leaving or rejoining the leaderboard.
 *
 * Reads on the server for the signed-in player only and takes no address or form input. The saves are in actions.js.
 * Never cached. The leaderboard itself comes in a later ticket, so this page says so.
 */
import Link from "next/link";
import { loadSettings } from "@/lib/profileSettings";
import RetryButton from "../RetryButton";
import { playerSession } from "../playerSession";
import { NameForm, LeaderboardForm } from "./SettingsForms";

export const dynamic = "force-dynamic";

function Shell({ title = "Settings", children }) {
  return (
    <main className="wrap dash">
      <p className="dash-note"><Link href="/dashboard">← My dashboard</Link></p>
      <h1>{title}</h1>
      {children}
    </main>
  );
}

export default async function SettingsPage() {
  const who = await playerSession("/dashboard/settings");
  if (who.trouble) return <Shell><div className="dash-card" role="alert"><p><strong>{who.trouble}</strong></p><RetryButton /></div></Shell>;

  const result = await loadSettings(who.admin, who.playerId);
  if (result.error) {
    console.error(`The settings page could not be read: ${result.error}`);
    return <Shell><div className="dash-card" role="alert"><p><strong>We could not read your settings.</strong></p><p>Nothing is lost. This page just could not read them.</p><RetryButton /></div></Shell>;
  }
  if (result.noProfile) {
    return <Shell><div className="dash-card"><p>This account does not have a player profile, so there are no settings to change. Staff accounts do not play for points.</p></div></Shell>;
  }

  return (
    <Shell title={result.name ? `${result.name}’s settings` : "Settings"}>
      <section className="dash-card" aria-labelledby="set-name">
        <h2 id="set-name">Display name</h2>
        <NameForm name={result.name} />
      </section>
      <section className="dash-card" aria-labelledby="set-board">
        <h2 id="set-board">Leaderboard</h2>
        <p className="dash-note">The leaderboard is coming soon. You can choose now whether you will be on it.</p>
        <LeaderboardForm hidden={result.hidden} />
      </section>
    </Shell>
  );
}
