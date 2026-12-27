"use client";
/** Tells the server what a reader did with a sample game (PP-90). It never throws and never waits: a game must play on whether or not it is counted. */
import { useEffect } from "react";

const KEY = "pressplay-visitor";

export function recordGameEvent(game, kind) {
  try {
    // Global Privacy Control: the reader asked not to be tracked. webdriver: an automated browser, not a reader.
    if (navigator.globalPrivacyControl || navigator.webdriver) return;
    let visitor = localStorage.getItem(KEY);
    if (!visitor) localStorage.setItem(KEY, (visitor = crypto.randomUUID()));
    fetch("/api/game-events", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ game, kind, visitor }) }).catch(() => {});
  } catch { /* storage is blocked: not counted */ }
}

/** Counts the page being opened. */
export default function RecordView({ game }) {
  useEffect(() => recordGameEvent(game, "view"), [game]);
  return null;
}
