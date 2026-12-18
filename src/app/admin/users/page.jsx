/** Admin Users (PP-44): a placeholder so the menu link opens its own page. */
import { adminGate } from "../gate";

export const dynamic = "force-dynamic";

export default async function AdminUsers() {
  const { refused } = await adminGate({ page: "users", needDb: false });
  if (refused) return refused;
  return (
    <>
      <h1>Users</h1>
      <p className="sub">Not built yet.</p>
    </>
  );
}
