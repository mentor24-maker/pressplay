"use client";
/**
 * A Sponsor Message as readers see it (PP-102). The page's saved copy can be
 * days old (it is rebuilt at most every 5 minutes, and only when someone visits),
 * so the end date is checked again here, in the reader's browser, in Mountain
 * time: a message whose End Date has passed is taken off the page even when the
 * saved copy still carries it. Nothing is recorded about the reader.
 */
import { useEffect, useState } from "react";
import { isSponsorRunning } from "@/lib/sitePages";
import { mountainDay } from "@/lib/gameEvents";

export function SponsorBody({ block }) {
  return (
    <aside className="sponsor" aria-label="Paid sponsor message">
      <span className="chip">Paid sponsor</span>
      <h3>{block.name}</h3>
      <p>{block.message}</p>
      <a className="btn" href={block.href} rel="sponsored noopener noreferrer" style={{ display: "inline-block", textDecoration: "none" }}>Visit {block.name}</a>
    </aside>
  );
}

export default function SponsorMessage({ block }) {
  const [running, setRunning] = useState(true); // the server only sends it while it is running
  useEffect(() => { setRunning(isSponsorRunning(block, mountainDay())); }, [block]);
  return running ? <SponsorBody block={block} /> : null;
}
