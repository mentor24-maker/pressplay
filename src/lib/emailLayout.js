/**
 * PressPlay Today: the one look shared by all three emails (PP-143): the welcome email (sent by `welcomeEmail.js`) and the two
 * Supabase templates (reset password, invite) that Dane pastes into Supabase's Email Templates screen.
 * Built the way mail apps need: a table layout, every style written on its own element, system fonts, no scripts, no web fonts, no
 * SVG (Gmail does not show it, so the logo is the PNG copy in `public/email-logo.png`). Colours come from the public site's `globals.css`.
 * Plain module, so it can be tested.
 */
export const SITE_URL = "https://app.pressplay.today";
export const LOGO_URL = `${SITE_URL}/email-logo.png`;
/** The logo's size in the email (the PNG file is twice this, so it stays sharp on phone screens). */
export const LOGO_SIZE = { width: 240, height: 76 };
export const COLORS = { blue: "#4169E1", navy: "#162536", panel: "#F3F7FF", muted: "#536272", white: "#FFFFFF" };
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function escapeHtml(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * The email's HTML. `href` is written exactly as given (the Supabase templates need `{{ .RedirectTo }}?token_hash=...&type=...`
 * untouched); a caller with an ordinary address passes `escapeHtml(address)`. Every other piece of text is escaped here.
 */
export function renderEmail({ title, heading, paragraphs, button, note, footer }) {
  const p = (text) => `<p style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:24px;color:${COLORS.navy};">${escapeHtml(text)}</p>`;
  const buttonHtml = button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:8px auto 20px;"><tr>` +
      `<td align="center" bgcolor="${COLORS.blue}" style="background-color:${COLORS.blue};border-radius:8px;">` +
      `<a href="${button.href}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:700;color:${COLORS.white};text-decoration:none;border-radius:8px;">${escapeHtml(button.label)}</a>` +
      `</td></tr></table>`
    : "";
  const noteHtml = note ? `<p style="margin:0;font-family:${FONT};font-size:14px;line-height:21px;color:${COLORS.muted};">${escapeHtml(note)}</p>` : "";
  return [
    `<!DOCTYPE html>`,
    `<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>`,
    `<body style="margin:0;padding:0;background-color:${COLORS.panel};">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLORS.panel}" style="background-color:${COLORS.panel};"><tr><td align="center" style="padding:24px 12px;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:${COLORS.white};border:1px solid ${COLORS.blue};border-radius:12px;"><tr><td align="center" style="padding:32px 28px;text-align:center;">`,
    `<img src="${LOGO_URL}" width="${LOGO_SIZE.width}" height="${LOGO_SIZE.height}" alt="PressPlay Today" style="display:block;border:0;margin:0 auto 24px;width:${LOGO_SIZE.width}px;max-width:100%;height:auto;font-family:${FONT};font-size:20px;font-weight:700;color:${COLORS.navy};">`,
    `<h1 style="margin:0 0 16px;font-family:${FONT};font-size:24px;line-height:30px;color:${COLORS.navy};">${escapeHtml(heading)}</h1>`,
    ...paragraphs.map(p),
    buttonHtml,
    noteHtml,
    `</td></tr></table>`,
    `<p style="margin:16px 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:${COLORS.muted};">${escapeHtml(footer)}</p>`,
    `</td></tr></table>`,
    `</body></html>`,
  ].join("\n");
}

export const FOOTER = "PressPlay Today, a daily news quiz. app.pressplay.today";

/** The welcome email (`siteUrl` has no trailing slash; empty means no button). */
export function welcomeLayout({ siteUrl }) {
  return renderEmail({
    title: "Welcome to PressPlay Today",
    heading: "Welcome to PressPlay Today",
    paragraphs: ["Hi there,", "Your PressPlay Today account was made, and you are signed in. You can play today's games and keep your points."],
    button: siteUrl ? { label: "Play now", href: escapeHtml(siteUrl) } : null,
    note: "If you did not make this account, you can ignore this email.",
    footer: FOOTER,
  });
}

/** Supabase's reset-password template. The link is exactly the one `/reset-password` reads (PP-140). Serves a player who forgot a password and
 *  a staff offer sent to someone who already has an account (`src/app/admin/users/actions.js`), so it names neither. */
export const RESET_LINK = "{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery";
export function resetPasswordTemplate() {
  return renderEmail({
    title: "Choose a new password",
    heading: "Choose a new password",
    paragraphs: ["Press the button to choose a password for your PressPlay Today account. The link works once."],
    button: { label: "Choose a password", href: RESET_LINK },
    note: "If you did not expect this email, you can ignore it. Nothing changes until you choose a password.",
    footer: FOOTER,
  });
}

/** Supabase's invite template: the link `/admin/register` reads (PP-47). */
export const INVITE_LINK = "{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=invite";
export function inviteTemplate() {
  return renderEmail({
    title: "You are invited to PressPlay Today",
    heading: "You are invited",
    paragraphs: ["You have been invited to help run PressPlay Today. Press the button to choose a password and join."],
    button: { label: "Accept the invite", href: INVITE_LINK },
    note: "If you did not expect this invitation, you can ignore this email. Nobody can sign in with it until a password is chosen.",
    footer: FOOTER,
  });
}

/** Suggested subject lines for the two templates (Supabase has a Subject box beside each). */
export const RESET_SUBJECT = "Choose a new password for PressPlay Today";
export const INVITE_SUBJECT = "You are invited to PressPlay Today";

/** WCAG contrast ratio of two #RRGGBB colours (4.5 is the least for normal text). */
export function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
