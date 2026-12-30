## 2026-12-29 — Send a confirmation email when a player registers

New players now get a short email saying their account was made. Sign-up stays instant, as Dane chose: the player is signed in at once and the email is only a courtesy. The email goes out through Resend and needs two server settings (`RESEND_API_KEY`, `MAIL_FROM`); until they are saved, nothing is sent and registering works exactly as before. If a send fails, the failure is only logged, so a registration that worked is never undone or hidden.

**Fixes after review.** Three problems were found and fixed. (1) A mail service that never answered kept the player on "Registering…" even though the account existed; the email now goes out after the answer is sent and gives up after 5 seconds. (2) A badly pasted key could end up in the server log through an error message; only the error's name is logged now. (3) The player's typed name was in the greeting, which would let anyone have PressPlay email a stranger a link-looking message; the greeting is now just "Hi there,".

**Second review round.** The email used to say "reply and we will remove it", but pressplay.today has no mailbox to receive replies, so a reply would have bounced and the account would have stayed. The email now just says "you can ignore this email.", and a test checks it never asks for a reply.
