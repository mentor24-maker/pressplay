#!/usr/bin/env node
// Refreshes the version mark at the end of supabase/schema.sql (PP-124).
//
//   node scripts/db_schema_mark.mjs
//
// Run it after every edit to supabase/schema.sql. It works out the file's code
// and rewrites the one line that holds it (or adds the line at the end). It
// touches nothing else, never connects to a database, and never runs the file.
// `npm run verify` fails when the file was edited and this was not run.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeMark, withFreshMark } from '../src/lib/schemaCheck.js';

const file = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'supabase', 'schema.sql');
const before = readFileSync(file, 'utf8');
const after = withFreshMark(before);
if (after === before) {
  console.log('supabase/schema.sql already has its current version mark.');
} else {
  writeFileSync(file, after);
  console.log(`supabase/schema.sql version mark refreshed (${computeMark(after)}).`);
}
