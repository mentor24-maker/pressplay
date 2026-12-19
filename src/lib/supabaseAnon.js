/** A plain Supabase client with the PUBLIC key and no saved session, for sending an email on someone's behalf (PP-60). Server only. */
import { createClient } from "@supabase/supabase-js";

export function supabaseAnon() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
