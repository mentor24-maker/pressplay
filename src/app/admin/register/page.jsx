/** Where an admin's invite link lands (PP-47). Open without a session; the link is confirmed with Supabase when the password is sent. No admin menu here. */
import { supabaseSettings } from "@/lib/supabaseServer";
import { hasInviteLink, INVALID_INVITE_MESSAGE } from "@/lib/staffUsers";
import { notConnected } from "../gate";
import RegisterForm from "./RegisterForm";
import TitleRow from "../TitleRow";

export const dynamic = "force-dynamic";
export const metadata = { title: "PressPlay Admin: Join", robots: { index: false, follow: false } };

export default async function AdminRegister({ searchParams }) {
  const { url, anonKey } = supabaseSettings();
  if (!url || !anonKey) return notConnected("register");
  const q = await searchParams;
  const tokenHash = typeof q?.token_hash === "string" ? q.token_hash : "";
  const type = typeof q?.type === "string" ? q.type : "";
  return (
    <>
      <TitleRow title="Join the Admin" />
      {hasInviteLink({ token_hash: tokenHash, type }) ? <RegisterForm tokenHash={tokenHash} type={type} /> : <p role="alert"><strong>{INVALID_INVITE_MESSAGE}</strong></p>}
    </>
  );
}
