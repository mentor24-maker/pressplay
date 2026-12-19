/** Player sign-in page (PP-60). Open to everyone. */
import LoginForm from "./LoginForm";

export const metadata = { title: "Sign in — PressPlay Today" };

export default async function LoginPage({ searchParams }) {
  const { next } = await searchParams;
  return (
    <main className="wrap">
      <h1>Sign in</h1>
      <p className="sub">Welcome back. Sign in to play.</p>
      <LoginForm next={typeof next === "string" ? next : ""} />
    </main>
  );
}
