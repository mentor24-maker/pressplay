/**
 * Write a quiz by hand (PP-74): a Daily News Quiz or a Know Your City quiz,
 * saved as a draft. Sign-in is checked in src/proxy.js and ../../gate.jsx;
 * the Save action checks it (and the staff role) again.
 */
import Link from "next/link";
import { adminGate } from "../../gate";
import NewGameForm from "./NewGameForm";

export const dynamic = "force-dynamic";

export default async function NewGame() {
  const { refused } = await adminGate({ page: "games", what: "write a game" });
  if (refused) return refused;
  return (
    <>
      <p><Link href="/admin/games">← All games</Link></p>
      <h1>New game</h1>
      <p className="sub">Write a quiz yourself. It saves as a draft; publish it from its page.</p>
      <NewGameForm />
    </>
  );
}
