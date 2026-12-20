import { test } from "node:test";
import assert from "node:assert/strict";
import { schemaHint, SCHEMA_BEHIND_HINT } from "./schemaHint.js";

test("schemaHint: a missing column or table says the database is behind", () => {
  assert.equal(schemaHint({ code: "42703", message: "x" }), SCHEMA_BEHIND_HINT);
  assert.equal(schemaHint({ code: "42P01", message: "x" }), SCHEMA_BEHIND_HINT);
  assert.equal(schemaHint({ code: "PGRST205", message: "Could not find the table 'public.drafter_runs' in the schema cache" }), SCHEMA_BEHIND_HINT);
  assert.match(SCHEMA_BEHIND_HINT, /supabase\/schema\.sql/);
});

test("schemaHint: any other code, no code, or no error gives nothing", () => {
  assert.equal(schemaHint({ code: "23505" }), "");
  assert.equal(schemaHint({ message: "boom" }), "");
  assert.equal(schemaHint(null), "");
  assert.equal(schemaHint(undefined), "");
});
