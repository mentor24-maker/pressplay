/**
 * PressPlay Today — the gate in front of /admin (PP-21).
 *
 * Next 16's proxy (formerly middleware). It runs ONLY on /admin paths
 * (see `config.matcher`), checks the password with adminRefusal, and
 * answers the refusal before the page runs. The home page and the cron
 * addresses never pass through here.
 */
import { NextResponse } from "next/server";
import { adminRefusal } from "./lib/adminAuth.js";

export function proxy(request) {
  const refusal = adminRefusal(process.env.ADMIN_SECRET, request.headers.get("authorization"));
  if (!refusal) return NextResponse.next();
  return new NextResponse(refusal.body, {
    status: refusal.status,
    headers: { ...refusal.headers, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
