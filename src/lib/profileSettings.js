/**
 * PressPlay Today — a player's own settings (PP-130): the display name and whether they are on the leaderboard.
 *
 * Names are saved only by the server, through the master key; a player's own key cannot write `profiles` at all (see
 * supabase/schema.sql). The name is checked here (taken? looks like an email?) and again by the database's unique rule,
 * so two saves at the same moment still leave one owner. Plain functions with the database client passed in, no `@/`
 * imports, so `node --test` can load them.
 */
import { checkDisplayName, isNameTaken, neutralName, NAME_TAKEN_MESSAGE } from "./playerAuth.js";

/**
 * Escapes the characters `ilike` treats as wildcards, so "100%" only matches "100%". Supabase's web API also reads `*` as "anything"
 * and cannot escape it, so `*` becomes `_` (any one character, which a real `*` also is): the filter may return a few extra names,
 * and nameInUse then compares them exactly.
 */
export function likeExact(text) {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/\*/g, "_");
}

const sameName = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/** Does another player already have this name, in any capitals? `exceptId` is the player asking. Returns { taken } or { error }. */
export async function nameInUse(admin, name, exceptId = null) {
  let q = admin.from("profiles").select("id, display_name").ilike("display_name", likeExact(name));
  if (exceptId) q = q.neq("id", exceptId);
  const { data, error } = await q.limit(1000);
  if (error) return { error: error.message || "the name check failed" };
  // The filter is only a first cut: the answer comes from comparing the names it returned with the wanted one, exactly.
  return { taken: Array.isArray(data) && data.some((r) => sameName(r.display_name, name)) };
}

/** A free "Player 4821", or null when the names cannot be read. */
export async function freeNeutralName(admin, random = Math.random) {
  for (let i = 0; i < 10; i++) {
    const name = neutralName(random);
    const used = await nameInUse(admin, name);
    if (used.error) return null;
    if (!used.taken) return name;
  }
  return `Player ${String(Math.floor(random() * 1e6)).padStart(6, "0")}`;
}

/** Saves the signed-in player's display name and reads it back. Returns { ok: true, name } or { error } in plain words. */
export async function saveDisplayName(admin, playerId, raw) {
  const checked = checkDisplayName(raw);
  if (!checked.ok) return { error: checked.error };
  const used = await nameInUse(admin, checked.name, playerId);
  if (used.error) return { error: "Your name was not saved because it could not be checked against the other players. Please try again." };
  if (used.taken) return { error: NAME_TAKEN_MESSAGE };
  const { data, error } = await admin.from("profiles").update({ display_name: checked.name }).eq("id", playerId).select("id, display_name").maybeSingle();
  if (error) return { error: isNameTaken(error) ? NAME_TAKEN_MESSAGE : "Your name was not saved. Please try again." };
  if (!data) return { error: "This account does not have a player profile, so there is no name to change." };
  if (data.display_name !== checked.name) return { error: "Your name was not saved. Please try again." };
  return { ok: true, name: checked.name };
}

/** Leaves (hidden = true) or rejoins the leaderboard, and reads the choice back. Returns { ok: true, hidden } or { error }. */
export async function setLeaderboardHidden(admin, playerId, hidden) {
  const value = hidden === true;
  const { data, error } = await admin.from("profiles").update({ leaderboard_hidden: value }).eq("id", playerId).select("id, leaderboard_hidden").maybeSingle();
  if (error) return { error: "Your choice was not saved. Please try again." };
  if (!data) return { error: "This account does not have a player profile." };
  if (data.leaderboard_hidden !== value) return { error: "Your choice was not saved. Please try again." };
  return { ok: true, hidden: value };
}

/** What the settings page shows: { name, hidden } for the player, { noProfile: true }, or { error }. */
export async function loadSettings(admin, playerId) {
  const { data, error } = await admin.from("profiles").select("id, display_name, leaderboard_hidden").eq("id", playerId).maybeSingle();
  if (error) return { error: error.message || "the settings could not be read" };
  if (!data) return { noProfile: true };
  return { name: typeof data.display_name === "string" ? data.display_name : "", hidden: data.leaderboard_hidden === true };
}

/**
 * Sign-in: finish a player whose profile has no name (a registration whose clean-up failed). Never any part of the email: the name they
 * registered with if it is still free, else a neutral "Player 4821". A profile that could not be READ is left alone, because a failed
 * read looks the same as "no name" and would overwrite a name the player chose. Returns { skipped } or { saved: name } or { error }.
 */
export async function repairMissingName(admin, user) {
  const { data: row, error: readError } = await admin.from("profiles").select("id, display_name").eq("id", user.id).maybeSingle();
  if (readError) {
    console.error(`A player's profile could not be read at sign-in, so no name was changed: ${readError.message}`);
    return { skipped: true };
  }
  if (row && String(row.display_name || "").trim()) return { skipped: true };
  const wanted = checkDisplayName(user.user_metadata?.display_name);
  const taken = wanted.ok ? await nameInUse(admin, wanted.name, user.id) : null;
  if (taken && taken.error) {
    // A failed check looks the same as "taken"; the registered name must not be given up for a neutral one. Try again at the next sign-in.
    console.error(`A missing display name was not repaired at sign-in because the name could not be checked: ${taken.error}`);
    return { skipped: true };
  }
  const name = wanted.ok && taken && taken.taken === false ? wanted.name : await freeNeutralName(admin);
  if (!name) return { skipped: true };
  const { error: saveError } = await admin.from("profiles").upsert({ id: user.id, display_name: name });
  if (saveError) {
    console.error(`A missing display name could not be saved at sign-in: ${saveError.message}`);
    return { error: saveError.message };
  }
  return { saved: name };
}
