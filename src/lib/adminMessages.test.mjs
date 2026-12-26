// The admin's one message strip (PP-82, Alphire UX 7.1 to 7.3): what shows, what is kept, and that no screen draws a result of its own.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { reduce, emptyState, heldError, lastsMs, withSubject, SUCCESS_MS, SAVED_MS } from "./adminMessages.js";

const run = (...events) => events.reduce(reduce, emptyState());
const err = (source, text) => ({ type: "show", source, kind: "error", text });
const ok = (source, text) => ({ type: "show", source, kind: "success", text });

test("success closes after four seconds, a Save's card after three, an error and a working line never on a timer", () => {
  assert.equal(SUCCESS_MS, 4000);
  assert.equal(SAVED_MS, 3000);
  assert.equal(lastsMs({ kind: "success" }), 4000);
  assert.equal(lastsMs({ kind: "info" }), 4000);
  assert.equal(lastsMs({ kind: "saved" }), 3000);
  assert.equal(lastsMs({ kind: "error" }), null);
  assert.equal(lastsMs({ kind: "working" }), null);
  const s = run(ok("a", "Hidden."));
  assert.equal(reduce(s, { type: "expire", seq: s.current.seq }).current, null);
  const e = run(err("a", "No."));
  assert.equal(reduce(e, { type: "expire", seq: e.current.seq }).current.text, "No.", "an error stays until its ×");
});

test("one message at a time: a newer one takes the strip", () => {
  const s = run(ok("a", "One."), ok("b", "Two."));
  assert.equal(s.current.text, "Two.");
});

test("a failure followed by a success elsewhere is still readable: the error is written again beside its own form", () => {
  const s = run(err("game:1", "Could not change the game: no."), ok("story:9", "Hidden."));
  assert.equal(s.current.text, "Hidden.");
  assert.equal(heldError(s, "game:1"), "Could not change the game: no.");
  assert.equal(heldError(s, "story:9"), null);
  // Its × removes it for good.
  const gone = reduce(s, { type: "dismissHeld", source: "game:1" });
  assert.equal(heldError(gone, "game:1"), null);
  // So does trying the same action again.
  const again = reduce(s, { type: "start", source: "game:1", text: "Working…" });
  assert.equal(heldError(again, "game:1"), null);
});

test("no result is shown twice: an error in the strip is not also written beside its form", () => {
  const s = run(err("game:1", "Could not."));
  assert.equal(heldError(s, "game:1"), null);
  assert.equal(s.current.text, "Could not.");
  // Once the strip's × is pressed it is gone everywhere, not moved beside the form.
  const closed = reduce(s, { type: "dismiss" });
  assert.equal(closed.current, null);
  assert.equal(heldError(closed, "game:1"), null);
});

test("a row that disappears still leaves its result: ending a source never removes a finished message", () => {
  const s = run({ type: "start", source: "story:1", text: "Working…" }, ok("story:1", 'Story "A": Hidden from the public site.'), { type: "end", source: "story:1" });
  assert.equal(s.current.text, 'Story "A": Hidden from the public site.');
  const e = run(err("player:2", "Not removed."), { type: "end", source: "player:2" });
  assert.equal(e.current.text, "Not removed.");
});

test("a slow step keeps its working line until it ends, however it ends, and only its own end clears it", () => {
  let s = run({ type: "start", source: "draft:what_happens_next", text: "What Happens Next?: Drafting…" });
  assert.equal(s.current.kind, "working");
  s = reduce(s, { type: "expire", seq: s.current.seq });
  assert.equal(s.current.kind, "working", "no timer closes it");
  s = reduce(s, { type: "end", source: "draft:other" });
  assert.equal(s.current.kind, "working", "another form's end leaves it");
  const done = reduce(s, { type: "end", source: "draft:what_happens_next" });
  assert.equal(done.current, null);
  // A result of its own replaces it too.
  const result = reduce(s, ok("draft:what_happens_next", "Made one draft."));
  assert.equal(result.current.text, "Made one draft.");
});

test("an error that arrives while a working line shows is kept, then written beside its form once the line ends", () => {
  let s = run({ type: "start", source: "draft:a", text: "Drafting…" }, err("game:3", "Could not."));
  s = reduce(s, ok("story:1", "Hidden."));
  assert.equal(heldError(s, "game:3"), "Could not.");
});

test("a step still running is not forgotten: its working line comes back when the message on top of it closes", () => {
  const draft = { type: "start", source: "draft:a", text: "Drafting…" };
  // start(draft), success(story), expire: the draft is unfinished, so its line returns.
  let s = run(draft, ok("story:1", "Hidden."));
  assert.equal(s.current.text, "Hidden.");
  s = reduce(s, { type: "expire", seq: s.current.seq });
  assert.equal(s.current.kind, "working");
  assert.equal(s.current.text, "Drafting…");
  // An error closed with its × gives the line back too, and ending the step then clears it.
  s = run(draft, err("game:1", "No."), { type: "dismiss" });
  assert.equal(s.current.text, "Drafting…");
  assert.equal(reduce(s, { type: "end", source: "draft:a" }).current, null);
  // A second Draft Now covers the first; when the second ends the first is back, and when both end the strip is empty.
  s = run(draft, { type: "start", source: "draft:b", text: "Drafting b…" });
  assert.equal(s.current.text, "Drafting b…");
  s = reduce(s, { type: "end", source: "draft:b" });
  assert.equal(s.current.text, "Drafting…");
  assert.equal(reduce(s, { type: "end", source: "draft:a" }).current, null);
  // Ending a step whose message has already been replaced does not disturb the message on show.
  s = run(draft, ok("story:1", "Hidden."), { type: "end", source: "draft:a" });
  assert.equal(s.current.text, "Hidden.");
  assert.equal(reduce(s, { type: "expire", seq: s.current.seq }).current, null);
});

test("messages name their thing", () => {
  assert.equal(withSubject('Story "Big Fire"', "Hidden from the public site."), 'Story "Big Fire": Hidden from the public site.');
  assert.equal(withSubject("", "Saved."), "Saved.");
  assert.equal(withSubject("x", ""), "");
});

// ---- what the screens may do ----
const adminDir = join(fileURLToPath(new URL("../app/admin", import.meta.url)));
function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}
const rel = (p) => p.slice(adminDir.length + 1);
/** The sign-in, register and accept pages have no admin frame yet, so no strip: their error stays beside the form (PP-82's recorded exception, docs/ALPHIRE_UX.md). */
const OWN_ERROR_BESIDE_FORM = ["login/LoginForm.jsx", "register/RegisterForm.jsx", "accept/AcceptForm.jsx"];

test("every admin form that runs an action runs its action through useReportedAction, and none keeps a result of its own", () => {
  const forms = files(adminDir).filter((p) => p.endsWith(".jsx") && /useReportedAction|useActionState/.test(readFileSync(p, "utf8")) && !OWN_ERROR_BESIDE_FORM.includes(rel(p)) && rel(p) !== "MessageStrip.jsx");
  assert.ok(forms.length >= 9, `expected the admin's forms, found ${forms.length}`);
  for (const p of forms) {
    const text = readFileSync(p, "utf8");
    assert.match(text, /useReportedAction\(/, `${rel(p)} must report its result to the strip with useReportedAction`);
    assert.doesNotMatch(text, /useActionState/, `${rel(p)} runs an action without reporting it: use useReportedAction`);
    assert.doesNotMatch(text, /role="(alert|status)"/, `${rel(p)} draws its own result: use useReportedAction and <HeldError />`);
    assert.doesNotMatch(text, /function Result\b/, `${rel(p)} keeps its own Result component`);
  }
});

test("the layout draws the strip once, around every admin page", () => {
  const layout = readFileSync(join(adminDir, "layout.jsx"), "utf8");
  assert.match(layout, /<MessageProvider>/);
  assert.equal((layout.match(/<MessageStrip \/>/g) || []).length, 1);
  const strips = files(adminDir).filter((p) => p.endsWith(".jsx") && rel(p) !== "layout.jsx" && rel(p) !== "MessageStrip.jsx" && /<MessageStrip\b/.test(readFileSync(p, "utf8")));
  assert.deepEqual(strips.map(rel), []);
});

test("Today's Five keeps its full list of problems beside the form and sends the strip one line", () => {
  const text = readFileSync(join(adminDir, "today/PicksForm.jsx"), "utf8");
  assert.match(text, /errorText:/);
  assert.match(text, /state\.problems\.map/);
});

test("the Users page says access was removed once: the marker leaves the address after it shows", () => {
  const strip = readFileSync(join(adminDir, "MessageStrip.jsx"), "utf8");
  assert.match(strip, /searchParams\.delete\(key\)/);
  assert.match(strip, /history\.replaceState\(null,/, "Next's own history state must not be passed back, or its router does not learn the new address");
  assert.match(readFileSync(join(adminDir, "users/page.jsx"), "utf8"), /<ArrivedMessage /);
  assert.doesNotMatch(readFileSync(join(adminDir, "users/page.jsx"), "utf8"), /role="status"/);
});

test("a result is sent by the action itself, never from an effect in the form that the page may remove", () => {
  const strip = readFileSync(join(adminDir, "MessageStrip.jsx"), "utf8");
  const hook = strip.slice(strip.indexOf("export function useReportedAction"), strip.indexOf("export function HeldError"));
  assert.match(hook, /await o\.action\(/);
  assert.match(hook, /type: "show"/);
  assert.doesNotMatch(hook, /useEffect\([^)]*\[state\]/, "a result sent from an effect is lost when the form leaves the page");
  assert.doesNotMatch(strip, /export function useResult\b/);
});

test("the strip sticks below the public site's header, not behind it", () => {
  const strip = readFileSync(join(adminDir, "MessageStrip.jsx"), "utf8");
  assert.match(strip, /header\.nav/);
  const css = readFileSync(join(adminDir, "admin.css"), "utf8");
  assert.match(css, /\.admin-strip-slot \{[^}]*top: var\(--admin-header-h/s);
});

test("an error whose form is not on the page comes back to the strip when the newer message closes", () => {
  // A Draft Now error on Games, then the reader goes to Stories (the Games forms leave) and hides a story.
  let s = run({ type: "mount", source: "draft:a" }, err("draft:a", "Draft failed."), { type: "unmount", source: "draft:a" }, ok("story:1", "Hidden."));
  assert.equal(s.current.text, "Hidden.");
  s = reduce(s, { type: "expire", seq: s.current.seq });
  assert.equal(s.current.text, "Draft failed.", "the error must not be lost when the message that covered it closes");
  assert.equal(s.current.kind, "error");
  assert.equal(heldError(s, "draft:a"), null, "shown in the strip, so not shown twice");
  assert.equal(reduce(s, { type: "dismiss" }).current, null, "its × ends it for good");
});

test("an error whose form is still on the page is written beside that form, not put back in the strip", () => {
  let s = run({ type: "mount", source: "game:1" }, err("game:1", "Publish failed."), ok("story:1", "Hidden."));
  s = reduce(s, { type: "expire", seq: s.current.seq });
  assert.equal(s.current, null);
  assert.equal(heldError(s, "game:1"), "Publish failed.");
});

test("a form that leaves the page while its error is held and the strip is free hands the error to the strip", () => {
  let s = run({ type: "mount", source: "player:1" }, err("player:1", "Could not remove."), ok("x", "Done."));
  s = reduce(s, { type: "expire", seq: s.current.seq });
  assert.equal(s.current, null);
  s = reduce(s, { type: "unmount", source: "player:1" });
  assert.equal(s.current.text, "Could not remove.");
});

test("a working line shows at once and the strip's state is a store, not a reducer React defers", () => {
  const strip = readFileSync(join(adminDir, "MessageStrip.jsx"), "utf8");
  assert.match(strip, /useSyncExternalStore/, "an update sent from inside a form's action is held by React until the action ends, so the working line would not show");
  assert.doesNotMatch(strip, /useReducer/);
});

test("every form hands useReportedAction an action that exists in that form", () => {
  const forms = files(adminDir).filter((p) => p.endsWith(".jsx") && /useReportedAction\(/.test(readFileSync(p, "utf8")) && rel(p) !== "MessageStrip.jsx");
  assert.ok(forms.length >= 9);
  for (const p of forms) {
    const text = readFileSync(p, "utf8");
    const imported = new Set([...text.matchAll(/import\s*\{([^}]*)\}\s*from/g)].flatMap((m) => m[1].split(",").map((x) => x.trim().split(/\s+as\s+/).pop())));
    // Each function that calls the hook: its own parameters and the module's imports are what the action may be named from.
    const parts = text.split(/\n(?=(?:export default )?function )/);
    for (const part of parts) {
      for (const m of part.matchAll(/useReportedAction\(\s*[^,]+,\s*([A-Za-z_$][\w$]*)\s*[,)]/g)) {
        const name = m[1];
        const head = part.slice(0, part.indexOf("{", part.indexOf(")")) + 1);
        const params = new RegExp(`[({,]\\s*${name.replace(/\$/g, "\\$")}\\s*[,}=]`).test(head.slice(head.indexOf("(")));
        assert.ok(imported.has(name) || params, `${rel(p)}: ${name} is handed to useReportedAction but is neither imported nor a parameter of its function`);
      }
    }
  }
});

test("clear drops an open error and every held one, so nothing greets the next person after Sign Out", () => {
  let s = emptyState();
  s = reduce(s, { type: "mount", source: "a" });
  s = reduce(s, { type: "show", source: "a", kind: "error", text: "Game 2: could not publish" });
  s = reduce(s, { type: "show", source: "b", kind: "success", text: "Story hidden" });
  s = reduce(s, { type: "clear" });
  assert.equal(s.current, null);
  assert.deepEqual(s.held, {});
  assert.equal(heldError(s, "a"), null);
  assert.equal(s.mounted.a, 1, "forms still on the page stay recorded");
  // the next message still gets a fresh number
  s = reduce(s, { type: "show", source: "c", kind: "success", text: "ok" });
  assert.equal(s.current.text, "ok");
});

test("the sign-in, register and accept pages draw no strip and empty its state", () => {
  const strip = readFileSync(join(adminDir, "MessageStrip.jsx"), "utf8");
  assert.match(strip, /isAuthPage/);
  assert.match(strip, /type: "clear"/);
  assert.match(strip, /\/\^\\\/admin\\\/\(login\|register\|accept\)/);
});

test("every admin table scrolls inside its own box, so the page never moves sideways and the strip stays on screen", () => {
  // Since PP-84 a page draws no <table> of its own: every table is the shared AdminTable, whose wrap scrolls inside itself.
  for (const p of files(adminDir).filter((f) => f.endsWith(".jsx") && !f.endsWith("AdminTable.jsx"))) {
    assert.doesNotMatch(readFileSync(p, "utf8"), /<table\b/, `${rel(p)}: draw a table with AdminTable`);
  }
  const table = readFileSync(join(adminDir, "AdminTable.jsx"), "utf8");
  assert.match(table, /<div className="table-wrap">\s*<table\b/);
  assert.match(readFileSync(join(adminDir, "admin.css"), "utf8"), /\.table-wrap\s*\{[^}]*overflow:\s*auto/);
});
