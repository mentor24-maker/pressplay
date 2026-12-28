/**
 * The morning newsletter draft (PP-98): turns the day's saved Today's Five
 * into a subject, an introduction, and the email as HTML and as plain text.
 * Plain functions with no `@/` imports and no database, so `node --test` can
 * load them. PressPlay sends nothing; staff copy the draft into their own mail
 * service.
 *
 * Headlines, snippets and outlet names come from outside feeds, so every one
 * is escaped in the HTML, and a story links only to an http or https address.
 * The inline styles live here (email needs them) and not in the admin's files,
 * which may not carry a `style` attribute.
 */

/** Only these two kinds of address become links. Returns the cleaned address, or null. */
export function safeLink(url) {
  if (typeof url !== "string") return null;
  const text = url.trim();
  if (!text) return null;
  try {
    const parsed = new URL(text);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Escapes text for use in HTML, in a tag's content or inside a double-quoted attribute. */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Today's picks as the stories to print, in slot order. `picks` is
 * [{ slot, story_guid }], `rows` the stories read from the database (any
 * order). A hidden story, or one that cannot be found, is left out and counted.
 */
export function orderStories(picks, rows) {
  const byGuid = new Map((rows || []).map((r) => [r.guid, r]));
  const stories = [];
  let leftOut = 0;
  for (const pick of [...(picks || [])].sort((a, b) => a.slot - b.slot)) {
    const row = byGuid.get(pick.story_guid);
    if (!row || row.hidden_at) {
      leftOut += 1;
      continue;
    }
    stories.push({ guid: row.guid, title: String(row.title ?? "").trim(), url: row.url, source: String(row.source ?? "").trim(), snippet: String(row.snippet ?? "").trim() });
  }
  return { stories, leftOut };
}

/** "Today's Five: " and the headline in the lowest filled slot. */
export function defaultSubject(stories) {
  const first = stories && stories[0];
  return first && first.title ? `Today's Five: ${first.title}` : "Today's Five";
}

/** "2026-12-28" -> "Monday, December 28, 2026" (the day is already a Mountain-time calendar day, so no time zone shifts it). */
export function dayLabel(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day));
  if (!m) return "";
  const at = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  if (Number.isNaN(at.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(at);
}

/** Fixed wording, never written by AI. */
export function defaultIntro(day, count = 5) {
  const label = dayLabel(day);
  const words = ["no", "one", "two", "three", "four", "five"];
  const n = Number.isInteger(count) && count >= 1 && count <= 5 ? count : 5;
  const stories = n === 1 ? "story" : "stories";
  return `Good morning. Here ${n === 1 ? "is" : "are"} today's ${words[n]} ${stories} from PressPlay Today${label ? ` for ${label}` : ""}.\nTap a headline to read the full story at the outlet that reported it.`;
}

const FONT = "font-family:Georgia,'Times New Roman',serif;";

/** The email as HTML, with inline styles. `intro` is typed text: paragraphs split on a blank line, a single line break stays a break. */
export function toHtml({ intro = "", stories = [] }) {
  const paragraphs = String(intro)
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="${FONT}font-size:16px;line-height:1.5;margin:0 0 16px;">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`);
  const items = stories.map((s, i) => {
    const link = safeLink(s.url);
    const headline = escapeHtml(s.title);
    const head = link ? `<a href="${escapeHtml(link)}" style="color:#1a1a1a;text-decoration:underline;">${headline}</a>` : headline;
    const snippet = s.snippet ? `<p style="${FONT}font-size:15px;line-height:1.5;margin:0 0 4px;">${escapeHtml(s.snippet)}</p>` : "";
    const source = s.source ? `<p style="${FONT}font-size:13px;color:#555555;margin:0;">${escapeHtml(s.source)}</p>` : "";
    return `<div style="margin:0 0 20px;"><h2 style="${FONT}font-size:19px;line-height:1.3;margin:0 0 6px;">${i + 1}. ${head}</h2>${snippet}${source}</div>`;
  });
  return `<div style="max-width:600px;margin:0 auto;color:#1a1a1a;">${paragraphs.join("")}${items.join("")}</div>`;
}

/** The same words as plain text, each link written out in full. */
export function toText({ intro = "", stories = [] }) {
  const parts = [];
  const lead = String(intro).replace(/\r\n?/g, "\n").trim();
  if (lead) parts.push(lead);
  stories.forEach((s, i) => {
    const lines = [`${i + 1}. ${s.title}`];
    if (s.snippet) lines.push(s.snippet);
    if (s.source) lines.push(s.source);
    const link = safeLink(s.url);
    if (link) lines.push(link);
    parts.push(lines.join("\n"));
  });
  return parts.join("\n\n") + "\n";
}
