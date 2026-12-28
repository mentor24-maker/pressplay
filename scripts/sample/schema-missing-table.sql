-- A sample setup file for `npm run --silent db-schema:check -- --schema <this file>` (PP-114).
-- It declares a table that does not exist in the live database, so you can see
-- the alarm line without changing anything. Never run this file.
create table if not exists sample_table_that_is_not_there (
  id    bigint generated always as identity primary key,
  label text not null
);
