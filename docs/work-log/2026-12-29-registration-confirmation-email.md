## 2026-12-29 — Send a confirmation email when a player registers

New players now get a short email saying their account was made. Sign-up stays instant, as Dane chose: the player is signed in at once and the email is only a courtesy. The email goes out through Resend and needs two server settings (`RESEND_API_KEY`, `MAIL_FROM`); until they are saved, nothing is sent and registering works exactly as before. If a send fails, the failure is only logged, so a registration that worked is never undone or hidden.
