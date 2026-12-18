/** The admin frame (PP-44): a side menu on every /admin page, showing only the links the signed-in role may open (PP-46). The sign-in check is in src/proxy.js and in each page. */
import AdminMenu from "./AdminMenu";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";

export const metadata = { title: "PressPlay admin", robots: { index: false, follow: false } };

/** The signed-in person's role, or null (not signed in, no role, or the staff table unreadable: the pages say why). */
async function menuRole() {
  try {
    const { url, anonKey } = supabaseSettings();
    if (!url || !anonKey) return null;
    return await staffRoleOf(await currentUser());
  } catch {
    return null;
  }
}

export default async function AdminLayout({ children }) {
  const role = await menuRole();
  return (
    <div className="wrap" style={{ display: "flex", gap: 24, alignItems: "flex-start" }}>
      <AdminMenu role={role} />
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}
