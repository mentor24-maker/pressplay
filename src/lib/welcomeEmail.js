/**
 * PressPlay Today: the "your account was made" email sent after a player registers (PP-141, Dane chose A on 2026-12-29:
 * keep instant sign-up, and also send an email). Plain module, so it can be tested.
 * The email goes out through Resend's web address (fetch), because Supabase has no ready-made welcome email for an account made with
 * `createUser`. It needs two server-only settings: RESEND_API_KEY and MAIL_FROM (an address on a domain verified at Resend).
 * Without them nothing is sent. A failed send never undoes or hides a registration that worked: it returns { sent: false, why }.
 */
export const RESEND_URL = "https://api.resend.com/emails";
/** The longest the mail service may take before the send is given up (milliseconds). */
export const SEND_LIMIT_MS = 5000;
export const WELCOME_SUBJECT = "Welcome to PressPlay Today";

function escapeHtml(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The subject, plain text and HTML of the email. The player's name is left out on purpose: the address is not proven, so a typed name
 *  would let anyone have PressPlay email a stranger words of their choosing (a link-looking name becomes a clickable link in mail apps). */
export function welcomeEmail({ siteUrl }) {
  const link = String(siteUrl || "").replace(/\/+$/, "");
  const text = [
    "Hi there,",
    "",
    "Your PressPlay Today account was made, and you are signed in. You can play today's games and keep your points.",
    link ? `Play now: ${link}` : "",
    "",
    "If you did not make this account, you can ignore this email, or reply and we will remove it.",
  ].filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n");
  const html = [
    "<p>Hi there,</p>",
    "<p>Your PressPlay Today account was made, and you are signed in. You can play today's games and keep your points.</p>",
    link ? `<p><a href="${escapeHtml(link)}">Play now</a></p>` : "",
    "<p>If you did not make this account, you can ignore this email, or reply and we will remove it.</p>",
  ].join("");
  return { subject: WELCOME_SUBJECT, text, html };
}

/** Sends it. Never throws. Returns { sent: true } or { sent: false, why } (the why is for the server log, never for the player). */
export async function sendWelcomeEmail({ to, env = process.env, post = fetch }) {
  const key = String(env.RESEND_API_KEY || "").trim();
  const from = String(env.MAIL_FROM || "").trim();
  if (!key || !from) return { sent: false, why: "email is not set up (RESEND_API_KEY or MAIL_FROM is missing)" };
  if (!to) return { sent: false, why: "no address to send to" };
  const mail = welcomeEmail({ siteUrl: env.NEXT_PUBLIC_SITE_URL || "https://app.pressplay.today" });
  try {
    const res = await post(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject: mail.subject, text: mail.text, html: mail.html }),
      signal: AbortSignal.timeout(SEND_LIMIT_MS),
    });
    if (res && res.ok) return { sent: true };
    return { sent: false, why: `the mail service answered ${res ? res.status : "nothing"}` };
  } catch (e) {
    // Only the error's name, never its message: a badly pasted key can end up inside the message, and keys never reach a log.
    return { sent: false, why: `the mail service could not be reached (${e && e.name ? e.name : "Error"})` };
  }
}
