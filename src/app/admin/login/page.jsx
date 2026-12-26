/** Staff sign-in page (PP-45). Open to everyone; the admin menu is not shown here. */
import { redirect } from "next/navigation";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { safeNext } from "@/lib/adminAuth";
import { notConnected } from "../gate";
import LoginForm from "./LoginForm";
import TitleRow from "../TitleRow";

export const dynamic = "force-dynamic";
export const metadata = { title: "PressPlay Admin Sign In", robots: { index: false, follow: false } };

export default async function AdminLogin({ searchParams }) {
  const { url, anonKey } = supabaseSettings();
  if (!url || !anonKey) return notConnected("sign in");
  const { next } = await searchParams;
  const target = safeNext(typeof next === "string" ? next : "");
  if (await currentUser()) redirect(target);
  return (
    <>
      <TitleRow title="Staff Sign In" />
      <LoginForm next={target} />
    </>
  );
}
