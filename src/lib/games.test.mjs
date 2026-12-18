import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { GAMES } from "./games.js";

test("every game has a unique slug, a colour and a picture that exists", () => {
  assert.equal(new Set(GAMES.map((g) => g.slug)).size, GAMES.length);
  for (const g of GAMES) {
    assert.match(g.color, /^#[0-9A-F]{6}$/i);
    assert.ok(existsSync(new URL(`../../public${g.image}`, import.meta.url)), g.image);
  }
});

test("Know Your City is playable; unbuilt games have no link", () => {
  assert.equal(GAMES.find((g) => g.slug === "know-your-city").href, "/know-your-city");
  for (const g of GAMES) assert.ok(g.href === null || g.href.startsWith("/"));
});

test("every game says how to play, and the menu links to the Games page", async () => {
  for (const g of GAMES) assert.ok(typeof g.how === "string" && g.how.length > 10, g.slug);
  const { readFile } = await import("node:fs/promises");
  const header = await readFile(new URL("../components/SiteHeader.jsx", import.meta.url), "utf8");
  assert.match(header, /href: "\/games"/);
});
