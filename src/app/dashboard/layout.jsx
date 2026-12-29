/** The player dashboard's shell (PP-128): a title for the tab, and no place in search results (it holds one player's numbers). */
export const metadata = {
  title: "My dashboard — PressPlay Today",
  robots: { index: false, follow: false },
};

export default function DashboardLayout({ children }) {
  return children;
}
