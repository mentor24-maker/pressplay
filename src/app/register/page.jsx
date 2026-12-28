/** Player registration page (PP-60). Open to everyone. */
import RegisterForm from "./RegisterForm";

export const metadata = { title: "Register to Play — PressPlay Today" };

export default function RegisterPage() {
  return (
    <main className="wrap">
      <h1>Register to Play</h1>
      <p className="sub">Make a free account to see how your answers compare with others in your community.</p>
      <RegisterForm />
    </main>
  );
}
