/**
 * PressPlay Today — the gate in front of /admin (PP-21, sign-in by PP-45).
 *
 * Next 16's proxy (formerly middleware). It runs on every page except static files (PP-60: it keeps a player's sign-in fresh on public pages, and never gates them). Only /admin is gated. Every /admin address except the login page and the invite pages (/admin/register, PP-47, and /admin/accept, PP-60) needs a
 * Supabase session, else it redirects to /admin/login. It also refreshes the
 * session cookie, as @supabase/ssr requires. Each page and the Approve action
 * check again themselves (src/app/admin/gate.jsx).
 */
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { adminRefusal, LOGIN_PATH, isOpenAdminPath } from "./lib/adminAuth.js";
import { hasSessionCookie } from "./lib/playerAuth.js";

export async function proxy(request) {
  const { pathname, search } = request.nextUrl;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const isOpen = isOpenAdminPath(pathname); // the login page and the invite landing page
  // A public page is never gated, and only refreshes the session of someone who has a sign-in cookie (PP-60).
  if (!isAdmin && !hasSessionCookie(request.cookies.getAll().map((c) => c.name))) return NextResponse.next();

  // Not connected: the login page and pages show the plain message themselves.
  if (!url || !anonKey) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  if (isOpen || !isAdmin) return response;

  if (adminRefusal({ url, anonKey, user: data?.user })) {
    const to = request.nextUrl.clone();
    to.pathname = LOGIN_PATH;
    to.search = pathname === "/admin" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    const redirect = NextResponse.redirect(to);
    redirect.headers.set("Cache-Control", "no-store");
    return redirect;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|logo.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
