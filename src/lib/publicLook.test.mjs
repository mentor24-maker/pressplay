// PressPlay's public look (PP-93): no outline is light grey, and text is readable. Both at least 4.5 to 1 on every background they sit on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GAMES } from "./games.js";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const root = Object.fromEntries([...css.slice(0, css.indexOf("}")).matchAll(/--([a-z0-9-]+):(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));

function contrast(a, b) {
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((n, c, i) => n + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const pale = (pairs) => pairs.filter(([, a, b]) => !(contrast(a, b) >= 4.5)).map(([name, a, b]) => `${name}: ${a} on ${b} is ${contrast(a, b).toFixed(2)} to 1`);

test("every outline and text colour of the site stands out on the page, a card and the play panel", () => {
  const pairs = [];
  for (const c of ["line", "blue", "blue-deep", "navy", "text", "muted", "teal-dark"]) for (const bg of ["paper", "card", "panel"]) pairs.push([c, root[c], root[bg]]);
  pairs.push(["chip", root["blue-deep"], root["blue-soft"]], ["button", "#ffffff", root.blue]);
  assert.deepEqual(pale(pairs), []);
});

test("each game's strong colour stands out on its pale one and on the page, and carries white text", () => {
  assert.deepEqual(pale(GAMES.flatMap((g) => [[g.slug, g.ink, g.color], [g.slug, g.ink, root.paper], [g.slug, "#ffffff", g.ink], [`${g.slug} text`, root.muted, g.color]])), []);
  assert.equal(new Set(GAMES.map((g) => g.ink)).size, GAMES.length, "no two games share a colour");
});

test("borders use a checked colour, never one typed in", () => {
  const ok = /var\(--(line|blue|navy|game-ink)\)|transparent|^\s*0/;
  const typed = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sel, body]) => [...body.matchAll(/(?:^|;)\s*border(?:-(?:top|right|bottom|left))?(?:-color)?:([^;]*)/g)].map((m) => [sel.trim(), m[1]])).filter(([, v]) => !ok.test(v));
  // A right or wrong answer, and the note's amber edge, say something by their colour.
  assert.deepEqual(typed.map(([sel]) => sel).sort(), [".option.right", ".option.wrong", ".signin-note"]);
});
