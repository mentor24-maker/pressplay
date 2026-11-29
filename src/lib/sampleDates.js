/**
 * Shift every <pubDate> in an RSS text by one shared amount, so the newest
 * lands `hoursBeforeNow` hours before `now`. One shared amount keeps the gaps
 * between items, so a deliberately old sample item stays old.
 * Used by the offline practice run (`npm run ingest:local`), whose saved
 * sample feed would otherwise go stale and be dropped by the 48-hour cutoff.
 */
const PUB_DATE = /<pubDate>([^<]*)<\/pubDate>/g;

export function shiftPubDates(xml, now = Date.now(), hoursBeforeNow = 3) {
  const times = [...xml.matchAll(PUB_DATE)].map((m) => Date.parse(m[1].trim())).filter(Number.isFinite);
  if (!times.length) return xml;
  const offset = now - hoursBeforeNow * 36e5 - Math.max(...times);
  return xml.replace(PUB_DATE, (whole, text) => {
    const t = Date.parse(text.trim());
    return Number.isFinite(t) ? `<pubDate>${new Date(t + offset).toUTCString()}</pubDate>` : whole;
  });
}
