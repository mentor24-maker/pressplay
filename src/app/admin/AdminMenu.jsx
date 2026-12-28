"use client";
/** The admin side menu (PP-44); `role` (PP-46) decides which links show. Marks the link for the page you are on. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "./login/actions";
import { menuFor } from "@/lib/staffRole";

const LINKS = [
  ["Dashboard", "/admin", "dashboard"],
  ["Today's Five", "/admin/today", "today"],
  ["Newsletter Draft", "/admin/newsletter", "newsletter"],
  ["Stories", "/admin/stories", "stories"],
  ["Sources", "/admin/sources", "sources"],
  ["Missed Stories", "/admin/coverage", "coverage"],
  ["Reader Clicks", "/admin/clicks", "clicks"],
  ["Games", "/admin/games", "games"],
  ["Train the AI", "/admin/train", "train"],
  ["Pages", "/admin/pages", "pages"],
  ["Community Events", "/admin/events", "events"],
  ["Reader Questions", "/admin/questions", "questions"],
  ["Users", "/admin/users", "users"],
  ["Players", "/admin/players", "players"],
  ["Subscribers", "/admin/subscribers", "subscribers"],
];

export default function AdminMenu({ role = null }) {
  const path = usePathname() || "";
  if (path === "/admin/login" || path === "/admin/register") return null; // the sign-in and invite pages have no menu
  const current = (href) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/"));
  return (
    <nav aria-label="Admin" className="admin-menu">
      <ul>
        {menuFor(role, LINKS).map(([label, href]) => (
          <li key={href}>
            <Link href={href} aria-current={current(href) ? "page" : undefined}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
      <form action={signOut}>
        <button type="submit" className="btn">Sign Out</button>
      </form>
    </nav>
  );
}
