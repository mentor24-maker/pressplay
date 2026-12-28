"use server";
/** Takes one event from the form on /events (PP-100). The rules, the limits and what is kept: src/lib/communityEvents.js. Nothing a person types is ever written to a log, and no address is saved. Returns { error, values, nonce } (what was typed comes back, so nothing is lost) or { done: true }. */
import { headers } from "next/headers";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { BUSY, NOT_SENT, PREVIEW, checkEvent, ipBrake, saveEvent } from "@/lib/communityEvents";

const brake = ipBrake(); // this server instance's memory only

const field = (formData, name) => (typeof formData.get(name) === "string" ? formData.get(name).slice(0, 2000) : "");

export async function submitEvent(_previous, formData) {
  const values = { title: field(formData, "title"), when: field(formData, "when"), place: field(formData, "place"), description: field(formData, "description"), link: field(formData, "link") };
  const refuse = (error) => ({ error, values, nonce: Date.now() });
  if (formData.get("website")) return { done: true }; // the hidden trap field: only a script fills it in; nothing is saved
  const checked = checkEvent(values);
  if (!checked.ok) return refuse(checked.error);
  if (process.env.VERCEL_ENV === "preview") return refuse(PREVIEW);
  const supabase = supabaseAdmin();
  if (!supabase) return refuse(NOT_SENT);
  const h = await headers();
  const address = (h.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  if (!brake.take(address)) return refuse(BUSY);
  const saved = await saveEvent(supabase, checked.value).catch(() => ({ ok: false, error: "the save failed" }));
  if (!saved.ok) { console.error(`A community event was not saved: ${saved.error}`); return refuse(NOT_SENT); }
  if (saved.full) { console.error("Community events reached the day's limit; this one was not saved."); return refuse(BUSY); }
  return { done: true };
}
