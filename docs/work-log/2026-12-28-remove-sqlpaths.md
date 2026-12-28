## 2026-12-28 — Database changes to PressPlay would be refused at merge: remove the sqlPaths setting

PP-114 added a setting, `sqlPaths`, that tells Spirality PressPlay has a database
folder. It was meant to stop a sample file being treated as SQL to run. It also
switched on Spirality's own check of the live database, which needs sign-in
settings PressPlay does not have, so Dane saw a "could not read production" warning
and any pull request that changes the database would have been refused.

The setting is gone. The sample file no longer ends in `.sql`, so nothing needs it.
The hourly `db-schema` check stays, and still raises an alarm when a merged database
change has not been run. If Spirality's own check is wanted later, add `sqlPaths`
and `productionSql` together.
