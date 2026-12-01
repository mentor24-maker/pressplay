/**
 * Story times, shown in one fixed zone (PP-26).
 *
 * Pages render on Vercel's server, whose clock is UTC, so a bare
 * `toLocaleString()` printed unlabelled UTC times. Every story time a reader
 * sees goes through `formatStoryTime` instead: Mountain time, with the zone
 * named (MST in winter, MDT in summer; the zone database decides which).
 */

/** The one place the display zone is named. */
export const STORY_TIME_ZONE = "America/Denver";

const FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: STORY_TIME_ZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

/**
 * Format a story's time, e.g. "Nov 30, 2026, 11:00 AM MST".
 * Takes a date string or a Date; returns "" when it is missing or unparseable.
 */
export function formatStoryTime(value) {
  if (value === null || value === undefined || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  // Newer Intl data puts a narrow no-break space before AM/PM; print plain spaces.
  return FORMAT.format(date).replace(/[  ]/g, " ");
}
