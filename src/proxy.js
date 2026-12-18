/**
 * PressPlay Today — the gate in front of /admin (PP-21, sign-in by PP-45).
 *
 * Next 16's proxy (formerly middleware). It runs ONLY on /admin paths (see
 * `config.matcher`). Every /admin address except the login page needs a
 * Supabase session, else it redirects to /admin/login. It also refreshes the
 * session cookie, as @supabase/ssr requires. Each page and the Approve action
 * check again themselves (src/app/admin/gate.jsx).
 */
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { adminRefusal, LOGIN_PATH } from "./lib/adminAuth.js";

export async function proxy(request) {
  const { pathname, search } = request.nextUrl;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const isLogin = pathname === LOGIN_PATH || pathname.startsWith(LOGIN_PATH + "/");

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
  if (isLogin) return response;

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
  matcher: ["/admin", "/admin/:path*"],
};
