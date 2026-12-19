/** Where a player account's emailed staff offer lands (PP-60). Open without a session; the link is confirmed with Supabase when the new password is sent. */
import { supabaseSettings } from "@/lib/supabaseServer";
import { INVALID_INVITE_MESSAGE } from "@/lib/staffUsers";
import { notConnected } from "../gate";
import AcceptForm from "./AcceptForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "PressPlay admin: accept", robots: { index: false, follow: false } };

export default async function AdminAccept({ searchParams }) {
  const { url, anonKey } = supabaseSettings();
  if (!url || !anonKey) return notConnected("accept an invite");
  const q = await searchParams;
  const tokenHash = typeof q?.token_hash === "string" ? q.token_hash : "";
  const type = typeof q?.type === "string" ? q.type : "";
  return (
    <>
      <h1>Accept your PressPlay staff role</h1>
      {tokenHash && type === "recovery" ? <AcceptForm tokenHash={tokenHash} /> : <p role="alert"><strong>{INVALID_INVITE_MESSAGE}</strong></p>}
    </>
  );
}
