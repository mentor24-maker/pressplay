"use client";
/** Tells the server what a reader did with a sample game (PP-90). It never throws and never waits: a game must play on whether or not it is counted. */
import { useEffect } from "react";

const KEY = "pressplay-visitor";

/** The reader's random id, or null when they must not be counted: Global Privacy Control (they asked not to be tracked), webdriver (an automated browser, not a reader), or blocked storage. Shared with src/components/StoryLink.jsx (PP-97). */
export function visitorId() {
  try {
    if (navigator.globalPrivacyControl || navigator.webdriver) return null;
    let visitor = localStorage.getItem(KEY);
    if (!visitor) localStorage.setItem(KEY, (visitor = crypto.randomUUID()));
    return visitor;
  } catch { return null; }
}

export function recordGameEvent(game, kind) {
  try {
    const visitor = visitorId();
    if (!visitor) return;
    fetch("/api/game-events", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game, kind, visitor }) }).catch(() => {});
  } catch { /* storage is blocked: not counted */ }
}

/** Counts the page being opened. */
export default function RecordView({ game }) {
  useEffect(() => recordGameEvent(game, "view"), [game]);
  return null;
}
