"use client";
/** The admin side menu (PP-44); `role` (PP-46) decides which links show. Marks the link for the page you are on. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "./login/actions";
import { menuFor } from "@/lib/staffRole";

const LINKS = [
  ["Dashboard", "/admin", "dashboard"],
  ["Today's Five", "/admin/today", "today"],
  ["Stories", "/admin/stories", "stories"],
  ["Sources", "/admin/sources", "sources"],
  ["Games", "/admin/games", "games"],
  ["Pages", "/admin/pages", "pages"],
  ["Users", "/admin/users", "users"],
  ["Players", "/admin/players", "players"],
];

export default function AdminMenu({ role = null }) {
  const path = usePathname() || "";
  if (path === "/admin/login" || path === "/admin/register") return null; // the sign-in and invite pages have no menu
  const current = (href) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/"));
  return (
    <nav aria-label="Admin" style={{ width: 160, flexShrink: 0, borderRight: "1px solid #ddd", padding: "16px 12px 16px 0" }}>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 }}>
        {menuFor(role, LINKS).map(([label, href]) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={current(href) ? "page" : undefined}
              style={{
                display: "block", padding: "6px 10px", borderRadius: 6, textDecoration: "none",
                fontWeight: current(href) ? 700 : 400, background: current(href) ? "#E8ECF8" : "transparent",
              }}
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
      <form action={signOut} style={{ marginTop: 16 }}>
        <button type="submit">Sign out</button>
      </form>
    </nav>
  );
}
