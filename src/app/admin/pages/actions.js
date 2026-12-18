"use server";
/** The page builder's writes (PP-49): create, save, publish, unpublish. Each checks the sign-in and the staff role itself (a server action is a separate request) and returns { error } or { message }; it never throws, since a production build hides a thrown message. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";
import { canSee } from "@/lib/staffRole";
import { createPage, savePage, publishPage, unpublishPage } from "@/lib/sitePages";

async function guard() {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
  const user = await currentUser();
  if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
  const supabase = supabaseAdmin();
  if (!supabase) return { error: "Supabase is not connected." };
  const role = await staffRoleOf(user, supabase);
  if (!canSee(role, "pages")) return { error: role ? "Your role may not change pages." : "Your account has no staff role." };
  return { supabase };
}

function refresh(...slugs) {
  revalidatePath("/admin/pages");
  for (const slug of slugs) if (slug) revalidatePath(`/${slug}`);
}

const field = (formData, name) => { const v = formData.get(name); return typeof v === "string" ? v : ""; };

// Every failure hands back what was typed, so the form never empties.
const keep = (error, formData) => ({ error, values: { title: field(formData, "title"), slug: field(formData, "slug") }, nonce: Date.now() });

export async function createPageAction(_prev, formData) {
  const g = await guard();
  if (g.error) return keep(g.error, formData);
  let res;
  try { res = await createPage(g.supabase, { title: field(formData, "title"), slug: field(formData, "slug") }); }
  catch (e) { return keep(`Could not create the page: ${e?.message || "unknown error"}`, formData); }
  if (!res.ok) return keep(res.error, formData);
  refresh();
  redirect(`/admin/pages/${res.page.id}`);
}

export async function savePageAction(_prev, formData) {
  const g = await guard();
  if (g.error) return { error: g.error };
  let blocks;
  try { blocks = JSON.parse(field(formData, "blocks") || "[]"); } catch { return { error: "The blocks could not be read. Reload the page and try again." }; }
  let res;
  try {
    res = await savePage(g.supabase, field(formData, "id"), {
      title: field(formData, "title"), slug: field(formData, "slug"), blocks, expectedUpdatedAt: field(formData, "updated_at") || undefined,
    });
  } catch (e) { return { error: `Could not save the page: ${e?.message || "unknown error"}` }; }
  if (!res.ok) return { error: res.error };
  refresh(res.page.slug, res.previousSlug);
  revalidatePath(`/admin/pages/${res.page.id}`);
  return { message: "Saved.", updatedAt: res.page.updated_at };
}

async function status(change, done, formData) {
  const g = await guard();
  if (g.error) return { error: g.error };
  let res;
  try { res = await change(g.supabase, field(formData, "id")); }
  catch (e) { return { error: `Could not change the page: ${e?.message || "unknown error"}` }; }
  if (!res.ok) return { error: res.error };
  refresh(res.page.slug);
  revalidatePath(`/admin/pages/${res.page.id}`);
  return { message: done, updatedAt: res.page.updated_at };
}

export async function publishPageAction(_prev, formData) { return status(publishPage, "Published.", formData); }
export async function unpublishPageAction(_prev, formData) { return status(unpublishPage, "Unpublished.", formData); }
