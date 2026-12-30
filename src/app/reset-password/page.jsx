/** Reset a forgotten password (PP-140). Open to everyone; the emailed link is confirmed with Supabase only when the new password is sent. */
import { supabaseSettings } from "@/lib/supabaseServer";
import { resetStage } from "@/lib/playerAuth";
import { AskForm, ChooseForm } from "./ResetForms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reset your password — PressPlay Today", robots: { index: false, follow: false } };

export default async function ResetPasswordPage({ searchParams }) {
  const { url, anonKey } = supabaseSettings();
  const q = await searchParams;
  const tokenHash = typeof q?.token_hash === "string" ? q.token_hash : "";
  const type = typeof q?.type === "string" ? q.type : "";
  const stage = resetStage({ token_hash: tokenHash, type });
  return (
    <main className="wrap">
      <h1>{stage === "choose" ? "Choose a new password" : "Reset your password"}</h1>
      {!url || !anonKey
        ? <p role="alert"><strong>Password reset is not available yet: Supabase is not connected.</strong></p>
        : stage === "choose"
          ? <ChooseForm tokenHash={tokenHash} />
          : <><p className="sub">Type the email you registered with. We will send a link to choose a new password.</p><AskForm /></>}
    </main>
  );
}
