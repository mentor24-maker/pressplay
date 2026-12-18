/** The instant today began in Mountain time (PP-44), for "published today" counts. */
import { STORY_TIME_ZONE } from "./storyTime.js";

const PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: STORY_TIME_ZONE, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});

/** Returns the ISO string of 00:00 Mountain time on the day `now` falls in. */
export function mountainMidnight(now = new Date()) {
  const p = Object.fromEntries(PARTS.formatToParts(now).map((x) => [x.type, x.value]));
  const sinceMidnightMs = ((Number(p.hour) * 60 + Number(p.minute)) * 60 + Number(p.second)) * 1000;
  // Subtracting the wall-clock time since midnight is exact except across a
  // daylight-saving change, which happens at 2 AM and never at midnight here.
  return new Date(now.getTime() - sinceMidnightMs - (now.getTime() % 1000)).toISOString();
}
