/** The admin frame (PP-44): a side menu on every /admin page. The password check is in src/proxy.js and in each page. */
import AdminMenu from "./AdminMenu";

export const metadata = { title: "PressPlay admin", robots: { index: false, follow: false } };

export default function AdminLayout({ children }) {
  return (
    <div className="wrap" style={{ display: "flex", gap: 24, alignItems: "flex-start" }}>
      <AdminMenu />
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}
