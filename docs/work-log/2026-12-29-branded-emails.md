## 2026-12-29 — Add PressPlay branding to welcome, reset and invite emails

The three emails PressPlay sends now look like they come from PressPlay Today: the logo on top, the site's blue and navy, one clear button and a short footer. Before, the welcome email was plain text with a bare "Play now" link.

All three share one layout (`src/lib/emailLayout.js`), built the way mail apps need (a table, styles on every piece, ordinary fonts, readable on a phone and with images blocked). The logo is a PNG copy because Gmail does not show SVG pictures. The reset-password and invite emails live in Supabase, so this change adds two ready-to-paste files, `supabase/email-templates/reset-password.html` and `invite.html`; Dane pastes them in after the merge. Tests check that each button's link is exactly the one the site reads, that the files match the layout, and that the colours are readable. Pictures of each email, wide and phone-sized, are in `docs/email-previews/`.

Nothing about when or to whom an email is sent has changed.
