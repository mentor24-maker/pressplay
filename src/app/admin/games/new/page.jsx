/**
 * Write a quiz by hand (PP-74): a Daily News Quiz or a Know Your City quiz,
 * saved as a draft. Sign-in is checked in src/proxy.js and ../../gate.jsx;
 * the Save action checks it (and the staff role) again.
 */
import Link from "next/link";
import { adminGate } from "../../gate";
import NewGameForm from "./NewGameForm";
import TitleRow from "../../TitleRow";

export const dynamic = "force-dynamic";

export default async function NewGame() {
  const { refused } = await adminGate({ page: "games", what: "write a game" });
  if (refused) return refused;
  return (
    <>
      <TitleRow title="New Game" trail={[["Games", "/admin/games"], ["New Game"]]} note="Write a quiz yourself: it saves as a draft, and you publish it from its page." />
      <NewGameForm />
    </>
  );
}
