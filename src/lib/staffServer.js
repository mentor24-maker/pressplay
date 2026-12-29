/** Looks up the signed-in person's staff role (PP-46) and newsroom (PP-126). Server only: reads the private `staff` table with the master key. */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { roleFor, parseAdminEmails } from "@/lib/staffRole";
import { newsroomFor } from "@/lib/newsrooms";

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

/**
 * The role and the newsroom of `user`: { role, newsroomId }. The newsroom comes from their `staff` row, never from the page;
 * an admin through STAFF_ADMIN_EMAILS only (no row) is in the first newsroom. `newsroomId` is null when the database is not connected.
 * Throws, in plain words, when the staff table or the newsroom cannot be read.
 */
export async function staffOf(user, supabase = supabaseAdmin()) {
  if (!user || !user.id) return { role: null, newsroomId: null };
  const adminEmails = parseAdminEmails(process.env.STAFF_ADMIN_EMAILS);
  let row = null;
  if (supabase) {
    const { data, error } = await supabase.from("staff").select("role,newsroom_id").eq("user_id", user.id).maybeSingle();
    if (error) throw new Error(`could not read the staff table: ${error.message}`);
    row = data;
  }
  return { role: roleFor({ user, row, adminEmails }), newsroomId: supabase ? newsroomFor(row) : null };
}
