## 2026-12-25 — Make PressPlay's Remove Access cancel a waiting staff invitation first

Remove Access used to delete a person's staff row first and only afterwards look for a staff offer still waiting on their account. Two things could go wrong. If the account could not be read, the page still said "Access removed" while the offer might stand. And if the offer could not be withdrawn, the staff row was already gone, so the person disappeared from the list with no button left to try again. An offer can be taken up for 7 days, which would have given them their access back.

Now the order is safe. The account is read first, and if that fails nothing is removed and the page says so. A waiting offer is withdrawn and read back before anything else; if that fails the person stays on the list and the message says nothing was removed, try again. Only then is the staff row removed and read back. If the row cannot be removed after the offer is gone, the message says exactly that, and pressing Remove Access again finishes the job. "Access removed" appears only when the row is gone and no offer is waiting. An account that no longer exists simply has no offer. Changing someone to editor also stops, rather than carrying on, if their account cannot be read.

Nothing here has been seen to happen on the live site; the tests carry each failure with made-up people. Finding old offers left behind by past removals: the account list shows `pending_staff_role` in each account's app metadata, so a read-only look through the accounts for that field would find them. That was left out of this change on purpose.

Review sent it back once: Supabase merges an account's private notes instead of replacing them, so the offer is now withdrawn by sending its two fields as empty values, the test stand-in merges the same way, and the "offer is withdrawn" message appears only when an offer really was withdrawn.

Round three: if the last check after removing someone could not be read, the page used to say their staff row was "still there", though it was most likely gone. It now says access was probably removed, could not be confirmed, and to reload and check the list.
