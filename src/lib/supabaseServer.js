/**
 * Server-side Supabase client that keeps the staff sign-in in a cookie (PP-45).
 * Uses the PUBLIC visitor key (NEXT_PUBLIC_SUPABASE_ANON_KEY), never the master
 * key. For pages and server actions; the proxy builds its own (it must write
 * the refreshed cookie onto the response).
 */
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

export function supabaseSettings() {
  return { url: process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY };
}

export async function supabaseServer() {
  const { url, anonKey } = supabaseSettings();
  if (!url || !anonKey) return null;
  const jar = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) jar.set(name, value, options);
        } catch {
          // Called from a page, where cookies cannot be written; the proxy refreshes them.
        }
      },
    },
  });
}

/** The signed-in user (checked with Supabase, not just read from the cookie), or null. */
export async function currentUser() {
  const supabase = await supabaseServer();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data?.user ?? null;
}
