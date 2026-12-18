/** Looks up the signed-in person's staff role (PP-46). Server only: reads the private `staff` table with the master key. */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { roleFor, parseAdminEmails } from "@/lib/staffRole";

/** The role of `user` ("admin", "editor" or null). `supabase` is the master-key client, if the caller already has one. */
export async function staffRoleOf(user, supabase = supabaseAdmin()) {
  if (!user || !user.id) return null;
  const adminEmails = parseAdminEmails(process.env.STAFF_ADMIN_EMAILS);
  let row = null;
  if (supabase) {
    const { data, error } = await supabase.from("staff").select("role").eq("user_id", user.id).maybeSingle();
    if (error) throw new Error(`could not read the staff table: ${error.message}`);
    row = data;
  }
  return roleFor({ user, row, adminEmails });
}
