"use server";
/** Resetting a forgotten password (PP-140): ask for the emailed link, then choose a new password. The reply to an ask never says whether the address has an account; the link is used up only when a valid new password is sent. A reset changes only the password: never a staff role, a waiting staff offer or the player mark. */
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { supabaseServer } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { repairMissingName } from "@/lib/profileSettings";
import { supabaseAnon } from "@/lib/supabaseAnon";
import { checkPassword, openRecoveryLink, retryCookieFor } from "@/lib/staffUsers";
import { checkResetRequest, resetBrake, RESET_SENT_MESSAGE, RESET_NOT_SENT_MESSAGE, RESET_RETRY_MESSAGE, resetRequestOutcome, RESET_LINK_INVALID_MESSAGE, RESET_PATH } from "@/lib/playerAuth";

const RETRY_COOKIE = "pp_reset_retry";

// Reset requests per address in the last 10 minutes, kept in this server instance's memory (a best-effort brake).
const recentByIp = new Map();
function countFromIp(ip) {
  const cutoff = Date.now() - 10 * 60 * 1000;
  const times = (recentByIp.get(ip) || []).filter((t) => t > cutoff);
  if (recentByIp.size > 5000) recentByIp.clear();
  recentByIp.set(ip, times);
  return times;
}

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || (host && host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Sends the reset email. Returns { sent: true, message } or { error }; the message is the same for any well-formed address. */
export async function requestReset(_previous, formData) {
  const checked = checkResetRequest(formData.get("email"));
  if (!checked.ok) return { error: checked.error };
  if (formData.get("website")) return { sent: true, message: RESET_SENT_MESSAGE }; // a hidden field only a script fills in
  const mailer = supabaseAnon();
  if (!mailer) return { error: "Password reset is not available yet: Supabase is not connected." };
  const h = await headers();
  const ip = (h.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const braked = resetBrake({ fromIp: countFromIp(ip).length });
  if (braked) return { error: braked };
  countFromIp(ip).push(Date.now());
  const { error } = await mailer.auth.resetPasswordForEmail(checked.email, { redirectTo: `${await origin()}${RESET_PATH}` });
  // Supabase answers the same for an address with no account, so only an error an unknown address would cause too may say "not sent".
  // Others (the per-account 60-second wait, a failed send) would reveal an existing account, so they get the normal reply and a server log.
  if (error) {
    console.error(`Password reset request: Supabase answered ${error.status || "no status"} ${error.code || error.name || ""}: ${error.message}`);
    if (resetRequestOutcome(error) === "not-sent") return { error: RESET_NOT_SENT_MESSAGE };
  }
  return { sent: true, message: RESET_SENT_MESSAGE };
}

/** Confirms the link (only now) and saves the new password. Success signs the account in and opens /games. */
export async function choosePassword(_previous, formData) {
  const supabase = await supabaseServer();
  if (!supabase) return { error: "Supabase is not connected." };
  const token_hash = String(formData.get("token_hash") || "");
  if (!token_hash) return { invalid: true, error: RESET_LINK_INVALID_MESSAGE };
  const checked = checkPassword(String(formData.get("password") || ""), String(formData.get("again") || ""));
  if (!checked.ok) return { error: checked.error }; // checked before the link is used up
  const jar = await cookies();
  const opened = await openRecoveryLink({ supabase, tokenHash: token_hash, retryCookieValue: jar.get(RETRY_COOKIE)?.value });
  if (opened.retry) return { error: RESET_RETRY_MESSAGE };
  if (opened.invalid) return { invalid: true, error: RESET_LINK_INVALID_MESSAGE };
  await supabase.auth.signOut({ scope: "others" }); // end every other sign-in on this account
  const { data: updated, error: pwError } = await supabase.auth.updateUser({ password: String(formData.get("password")) });
  if (pwError) {
    jar.set(RETRY_COOKIE, retryCookieFor(opened.id, token_hash), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: RESET_PATH, maxAge: 600 });
    return { error: `The password was not saved: ${pwError.message}. Try a different password; if it keeps failing, ask for a new link.` };
  }
  jar.delete({ name: RETRY_COOKIE, path: RESET_PATH }); // the cookie was set with this path, so it must be deleted with it
  // A player whose registration clean-up failed may have no profile row: finish it, as sign-in does.
  const admin = supabaseAdmin();
  if (admin && updated?.user?.app_metadata?.player === true) await repairMissingName(admin, updated.user);
  redirect("/games");
}
