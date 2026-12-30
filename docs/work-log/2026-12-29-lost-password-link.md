## 2026-12-29 — Add Lost Password link on login page

People who forgot their password, or who tried to register again with an email that already had an account, had no way back in. The sign-in page now has a "Lost Password?" link that opens a new reset page. They type their email and get a link by email. The reply is the same whether or not the address has an account, so the page cannot be used to find out who is registered. The link opens a form to choose a new password twice. The link is used up only when a good password is sent, so a mail scanner opening it, or a typo, does not waste it. If the site refuses the password (such as the old one again), they can try another without asking for a new email.

Registering with an email that already has an account now says plainly that no new account was made and the password just typed was not saved, with links to sign in or reset. Instant sign-up with no confirmation email is unchanged.

The check that opens the emailed link is now shared with the staff invite page, so the two cannot drift apart. Before this goes live, Dane must add the reset address to Supabase's redirect list, adjust the reset email template and check the email sender (details in `docs/OVERVIEW.md`).
