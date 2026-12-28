## 2026-12-27 — PressPlay has nowhere to keep points: add the points ledger and the rules, levels and badges it runs on (rework)

Review found three faults, now fixed. A player's "highest level reached" is no longer wiped when staff delete a level: the database refuses the delete until those players are moved. A points correction that arrives empty is refused instead of quietly paying the rule's points. A rule that is switched off no longer pays on its own, though a staff correction with its own points still works. Dates that do not exist (30 February) are refused before reaching the database, and the code notes that awards for a just-removed player fail the whole list, so callers must send only current players.

### Second rework round

A database that had already run the first version of the file kept the old rule on a player's "highest level reached" (deleting a level emptied it), because the file skipped a column that was already there. The file now drops and re-adds that one rule by name every time it runs, so any run ends with the right rule: a level somebody holds cannot be deleted until those players are moved.
