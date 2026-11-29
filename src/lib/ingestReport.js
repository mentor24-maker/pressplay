/**
 * The command line's report on full copy (scripts/ingest.mjs): counts only,
 * never the text itself. A step that failed says FAILED, never 0.
 */
import { fullCopyPolicy, RETENTION_DAYS, FAILED_LINK_RETRY_HOURS } from "./fullCopy.js";

const FAILED_LINK_STEPS = ["failed-links clean-up", "failed-links read", "failed-links write"];

/** Lines about full copy: counts only, never the text itself. A failed step says so. */
export function fullCopyLines(feedList, fc, writing) {
  const lines = [];
  const on = feedList.filter((f) => fullCopyPolicy(f).allowed).map((f) => f.name);
  const storing = fc.failed.filter((s) => s !== "clean-up" && !FAILED_LINK_STEPS.includes(s));
  const linkSteps = fc.failed.filter((s) => FAILED_LINK_STEPS.includes(s));
  if (!on.length) lines.push(`Full copy: off for all ${feedList.length} feeds (nothing stored privately).`);
  else {
    const head = `Full copy: on for ${on.length} feed(s) (${on.join(", ")}); ${fc.candidates} candidate stories`;
    if (!writing) lines.push(`${head} (dry run: no article page fetched, nothing stored).`);
    else {
      const outOfTime = `${fc.skippedForTime} left for the next run (out of time)`;
      if (storing.length) lines.push(`${head}; storing FAILED (${storing.join(", ")}), see the errors below; ${outOfTime}.`);
      else lines.push(`${head}, ${fc.stored} newly stored in story_bodies, ${outOfTime}.`);
      const counts = `${fc.skippedRecentFailures} skipped (failed in the last ${FAILED_LINK_RETRY_HOURS} h), ${fc.failuresRecorded} newly recorded`;
      lines.push(linkSteps.length
        ? `Failed links: FAILED (${linkSteps.map((s) => s.replace("failed-links ", "")).join(", ")}), see the errors below; ${counts}.`
        : `Failed links: ${counts}.`);
    }
  }
  if (writing) {
    lines.push(fc.failed.includes("clean-up")
      ? `Clean-up of full copy older than ${RETENTION_DAYS} days FAILED, see the errors below.`
      : `Clean-up: ${fc.deleted} full-copy row(s) older than ${RETENTION_DAYS} days deleted.`);
  }
  return lines.join("\n");
}
