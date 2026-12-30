## 2026-12-29 — Show admins accounts left hidden after staff access is removed

When an admin removed someone's staff access, the person's sign-in account stayed. If they had never registered as a player, that account then appeared on neither the Users page nor the Players page, and their email could not register again ("That email already has an account"). The only fix was opening Supabase by hand.

The Users page now has an "Accounts With No Access" list. It shows every account that is not staff, not a player and not an admin through the STAFF_ADMIN_EMAILS setting, old ones included. Each row has a Remove button that asks first, then deletes the account so the email can register again. The server checks again, at the moment of removal, that the account has no player profile and no staff row, so removing someone's staff access, or this button, can never delete a player's account.
