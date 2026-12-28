/**
 * The Subscribers download (PP-101): every subscriber as a CSV file. This is its
 * own address, so it checks the sign-in and the admin role itself (src/proxy.js
 * only checks that someone is signed in). A failed read gives an error, never a
 * short file. Never cached.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";
import { ADMINS_ONLY_MESSAGE, NO_ROLE_MESSAGE, canSee } from "@/lib/staffRole";
import { listSubscribers, toCsv } from "@/lib/subscribers";
import { mountainDay } from "@/lib/gameEvents";

export const dynamic = "force-dynamic";

const text = (status, body) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function GET() {
  try {
    const settings = supabaseSettings();
    if (!settings.url || !settings.anonKey) return text(503, "Supabase is not connected.");
    const user = await currentUser();
    if (adminRefusal({ ...settings, user })) return text(401, "Sign-in required.");
    const supabase = supabaseAdmin();
    if (!supabase) return text(503, "Supabase is not connected.");
    const role = await staffRoleOf(user, supabase);
    if (!canSee(role, "subscribers")) return text(403, role ? ADMINS_ONLY_MESSAGE : NO_ROLE_MESSAGE);
    const res = await listSubscribers(supabase);
    if (res.error) return text(500, `The list could not be read, so no file was made: ${res.error.message || "unknown error"}`);
    return new Response(toCsv(res.rows), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="subscribers-${mountainDay()}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return text(500, `The list could not be read, so no file was made: ${e?.message || "unknown error"}`);
  }
}
