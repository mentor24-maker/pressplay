/** The second lock every admin page runs (PP-44, sign-in by PP-45, roles by PP-46): the session check again, the staff role check, plus the Supabase-not-connected message. */
import { redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal, LOGIN_PATH } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffOf } from "@/lib/staffServer";
import { pageRefusal } from "@/lib/staffRole";
import TitleRow from "./TitleRow";

/** Returns { refused: <page> } when the page must not show, else { supabase, role, userId, newsroomId } (supabase is null when not connected, if `needDb` is false). Sends anyone without a session to the login page. `page` is the page's key in src/lib/staffRole.js ("dashboard", "today", "newsletter", "stories", "sources", "coverage", "clicks", "games", "train", "pages", "events", "questions", "users", "players", "subscribers"); a role that may not open it is refused in plain words. */
export async function adminGate({ page, needDb = true, what = "see this page" } = {}) {
  const settings = supabaseSettings();
  const user = settings.url && settings.anonKey ? await currentUser() : null;
  const refusal = adminRefusal({ ...settings, user });
  if (refusal?.kind === "not-connected") return { refused: notConnected("sign in") };
  if (refusal) redirect(LOGIN_PATH);
  const supabase = supabaseAdmin();
  let role;
  let newsroomId;
  try {
    ({ role, newsroomId } = await staffOf(user, supabase));
  } catch (e) {
    // The newsroom decides whose feedback a page may show, so when it cannot be read nothing is shown (PP-126).
    return { refused: <><TitleRow title="Could Not Check Your Account" /><p role="alert">Your account could not be checked, so nothing is shown: {e.message}.</p></> };
  }
  if (!role && !supabase) return { refused: notConnected(what, true) }; // the staff table cannot be read, so never guess
  const message = pageRefusal(role, page);
  if (message) return { refused: <><TitleRow title="No Access" /><p role="alert">{message}</p></> };
  if (!supabase && needDb) {
    return {
      refused: notConnected(what, true),
    };
  }
  return { supabase, role, userId: user.id, newsroomId };
}

/** The plain "Supabase is not connected" page; `master` also names the master-key setting. */
export function notConnected(what, master = false) {
  return (
    <>
      <TitleRow title="Supabase Is Not Connected" />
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
