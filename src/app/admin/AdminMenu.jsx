"use client";
/** The admin side menu (PP-44). Marks the link for the page you are on. */
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["Dashboard", "/admin"],
  ["Stories", "/admin/stories"],
  ["Games", "/admin/games"],
  ["Pages", "/admin/pages"],
  ["Users", "/admin/users"],
];

export default function AdminMenu() {
  const path = usePathname() || "";
  const current = (href) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/"));
  return (
    <nav aria-label="Admin" style={{ width: 160, flexShrink: 0, borderRight: "1px solid #ddd", padding: "16px 12px 16px 0" }}>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 }}>
        {LINKS.map(([label, href]) => (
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
    </nav>
  );
}
