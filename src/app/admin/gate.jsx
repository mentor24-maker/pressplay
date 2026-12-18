/** The second lock every admin page runs (PP-44): the password check again, plus the Supabase-not-connected message. */
import { headers } from "next/headers";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";

/** Returns { refused: <page> } when the page must not show, else { supabase } (null when not connected, if `needDb` is false). */
export async function adminGate({ needDb = true, what = "see this page" } = {}) {
  const refusal = adminRefusal(process.env.ADMIN_SECRET, (await headers()).get("authorization"));
  if (refusal) {
    return {
      refused: (
        <>
          <h1>Admin: {refusal.status === 503 ? "not set up." : "password required."}</h1>
          <p className="sub">{refusal.body}</p>
        </>
      ),
    };
  }
  const supabase = supabaseAdmin();
  if (!supabase && needDb) {
    return {
      refused: (
        <>
          <h1>Admin: Supabase is not connected.</h1>
          <p className="sub">
            Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code> to {what}.
          </p>
        </>
      ),
    };
  }
  return { supabase };
}

/** Safe to display: the NEXT_PUBLIC_ url, not a secret. */
export function supabaseHost() {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/^https?:\/\//, "") || "not set";
}
