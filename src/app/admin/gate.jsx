/** The second lock every admin page runs (PP-44, sign-in by PP-45): the session check again, plus the Supabase-not-connected message. */
import { redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal, LOGIN_PATH } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";

/** Returns { refused: <page> } when the page must not show, else { supabase } (null when not connected, if `needDb` is false). Sends anyone without a session to the login page. */
export async function adminGate({ needDb = true, what = "see this page" } = {}) {
  const settings = supabaseSettings();
  const refusal = adminRefusal({ ...settings, user: settings.url && settings.anonKey ? await currentUser() : null });
  if (refusal?.kind === "not-connected") return { refused: notConnected("sign in") };
  if (refusal) redirect(LOGIN_PATH);
  const supabase = supabaseAdmin();
  if (!supabase && needDb) {
    return {
      refused: notConnected(what, true),
    };
  }
  return { supabase };
}

/** The plain "Supabase is not connected" page; `master` also names the master-key setting. */
export function notConnected(what, master = false) {
  return (
    <>
      <h1>Admin: Supabase is not connected.</h1>
      <p className="sub">
        Set <code>NEXT_PUBLIC_SUPABASE_URL</code>
        {master ? <>, <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code></> : <> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code></>} to {what}.
      </p>
    </>
  );
}

/** Safe to display: the NEXT_PUBLIC_ url, not a secret. */
export function supabaseHost() {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/^https?:\/\//, "") || "not set";
}
