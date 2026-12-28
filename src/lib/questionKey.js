/**
 * PressPlay Today — a short name for a question, and its bars (PP-104). Runs in the browser and on the server.
 */

/**
 * Made from the question and its options, so editing either starts a fresh count
 * and a page cached before the edit cannot file an answer under another question.
 * A 53-bit hash (cyrb53): for telling questions apart, not for secrecy.
 */
export function questionKey(question, options) {
  const text = JSON.stringify([question, ...options]);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Whole percentages for a list of counts. All zero when nobody has answered. */
export function shares(counts) {
  const total = counts.reduce((sum, n) => sum + n, 0);
  return counts.map((n) => (total ? Math.round((100 * n) / total) : 0));
}

/** One line on how the player compares. `answer` is the right option, or null when there is none (yet). */
export function compareLine({ counts, mine, answer }) {
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (!total) return "No answers have been counted yet.";
  if (total === 1 && mine !== null) return "You are the first to answer this one. Come back to see how others did.";
  const pct = shares(counts);
  if (Number.isInteger(answer)) return `${pct[answer]}% of players got this one right.`;
  if (mine === null) return `${total.toLocaleString("en-US")} players made a pick.`;
  return `${pct[mine]}% of players picked the same as you.`;
}
