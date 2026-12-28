# Alphire UX in PressPlay

PressPlay's **admin screens** (everything under `/admin`) follow the Alphire UX
rulebook, the one set of rules every Alphire app's screens share: how a screen
works, its sizes and its spacing. Each app keeps **its own colours, font and
corners** (Dane, 2026-12-25: "shared rules but let each app keep its own
colors"), so the admin is recognisably PressPlay: its navy, its blue, its Inter
font. The **public site** does not follow the rulebook: it has a look of its
own (PP-93, `docs/OVERVIEW.md`), which shares one rule with it: no light grey
borders.

Cite a rule as "Alphire UX 4.1". The rulebook lives in the private alphire-ux
repository (on the Mini at `/Users/daneofearth/WebApps/alphire-ux/docs/RULEBOOK.md`).
This repository is public, so the rulebook's text and files are not copied
here; only the shared base values, which the admin stylesheet needs, are.

## What the admin takes so far

| Rulebook section | Where it shows | Ticket |
|---|---|---|
| 1. Capital letters | Titles, headings, the menu, the main buttons and the tab title are in Title Case | PP-80 |
| 2. Base values (shared sizes; PressPlay's own colours) | `src/app/admin/admin.css` | PP-80 |
| 4. The title row | `src/app/admin/TitleRow.jsx`: a trail, one `<h1>`, the main button at the right, at most one line under it | PP-80 |
| 8. Tables | `src/app/admin/AdminTable.jsx`: one look, sort buttons, search; Missed Stories (`/admin/coverage`) and Reader Clicks (`/admin/clicks`) and Reader Questions (`/admin/questions`) and Community Events (`/admin/events`) and Subscribers (`/admin/subscribers`) draw their lists with it | PP-84, PP-96, PP-97, PP-100, PP-101 |

The rule-by-rule table at the end of the rules is the audit (PP-85). Messages (7) are in (PP-82), dialogs (9) are in (PP-83) and tables (8) are in (PP-84), all below.

## Where the values live

`src/app/admin/admin.css` sets every value as a CSS custom property **on the
`.alphire-admin` class**, which wraps the admin frame
(`src/app/admin/layout.jsx`). Never in `:root` and never on a bare tag:
Next.js keeps a loaded stylesheet when a reader moves on to a public page, so
a loose rule would change what players see. Every rule in the file starts with
`.alphire-admin`. The values are in two groups, under the same names Alphire
uses:

- **Shared** (the block marked `alphire-ux tokens`): text sizes, line heights,
  spacing, control, field and table sizes. The same as Alphire's, and pinned by
  the test. Never edited by hand.
- **Look** (the block marked `PressPlay look`): every colour, the font and the
  corners. PressPlay's own. Navy, the page colour, the muted slate and the Inter
  font come from the palette in `globals.css`; the blues are typed in here, so
  the public site's royal blue (PP-93) does not change the admin. Change them
  freely, as long as text stays readable (below).

Also:

- `src/lib/alphireTokens.json` is the recorded copy of the shared values, used
  by the test.
- `globals.css` (the public site's stylesheet) is not edited. Where it reaches
  into the admin (`h1`, `.sub`, links, `.btn`, `.story`, `.chip`, `.meta`,
  `.setup`, the focus ring), `admin.css` overrides it inside the admin class.
- No colour is typed into a file under `src/app/admin/` outside the look block;
  use a name (`var(--border-strong)`).

### Darker shades, for readable text

Text on its background must reach 4.5 to 1. Where a brand colour is too pale
for that, the admin uses a darker shade and the brand colour stays on the
public site:

| Brand colour | Where it falls short | Admin uses |
|---|---|---|
| Blue `#165DFF` | as text on the pale blue `#E9EEFF` (4.49 to 1) | `--blue-deep` `#0733C9` for links and the table filter text |
| Teal `#0A9E96` | white on it is 3.31 to 1 | not used in the admin |
| Alphire's green `#00cc00` | white on it is 2.18 to 1 | `#15803d` for Save (hover `#166534`) |

Save is still a green and Delete still a red, so their meaning holds. The main
action is PressPlay's blue and the table heading its navy.

### Dark borders (PP-91)

Alphire UX 2.7: no light grey borders. Every outline and dividing line in the
admin is `--border-strong`, PressPlay's slate (`--muted`, `#536272`), including
on a disabled button. A plain button's border turns navy on hover and a box's
on focus. There is no paler border value. A filled button's edge is its own
fill, the blue mark beside the open page in the menu is a selection mark (4.49
to 1 on its pale blue), and the page preview keeps the public site's lines.

### Dashboard pods (PP-94)

Each dashboard section sits in a pod: a soft gradient from `--pod-from`
(`#DCE6FF`) to `--pod-to` (the public panel blue), a 2px `--border-strong`
border, and `--radius-container` corners. The 2px border is an exception to the
1px of rule 2.7, made at Dane's request for the pods only; every other border
stays 1px. Text and borders reach 4.5 to 1 on both gradient ends, which
`alphireUx.test.mjs` checks.

## Public content inside the admin

The page preview (`/admin/pages/[id]/preview`) draws a public page inside the
admin frame, and it must look like the public page. It is wrapped in
`.public-look`; every `admin.css` rule that could reach it is written
`:not(.public-look *)`, and `.public-look` restores the public page's font,
colour and background. Anything else that shows public content in the admin
wraps it the same way.

## Buttons and boxes (PP-81)

Alphire UX 3 and 6. Every admin button is `btn` plus at most one kind, and the
admin stylesheet draws each kind in PressPlay's colours:

| Kind | Class | Used for |
|---|---|---|
| White | `btn` | everything not below: Unpublish, Hide, Unhide, Block, Cancel, Add, Draft Now |
| Blue | `btn btn-primary` | the screen's one main action, in the title row (New Game, New Page); Sign In on the sign-in page |
| Green | `btn btn-save` | Save, Publish, Approve and Publish, Record the Result, Send Invite, Save as Draft, Set Password |
| Red | `btn btn-danger` | what removes: Retire, Remove Access, Remove |

`btn-sm` is the small size, for a table row. Every box sits inside a
`<label className="field">` (label above a text box) or `field-inline` (label
beside a short setting), takes a width class (`w-number`, `w-short`, `w-long`)
and never sets its own width. A radio or checkbox has its label on its right
(`check`).

## Messages (PP-82)

Alphire UX 7.1 to 7.4. **One strip** at the top of the page area
(`src/app/admin/MessageStrip.jsx`, drawn once by `layout.jsx`) shows every
result, one at a time, in plain words that name the thing ("Story "Title":
Hidden from the public site."). An error stays until its ×; success closes
after four seconds; after a Save a small card says so and fades after three
seconds; a working line ("Drafting…") stays until its step ends, however it
ends. The rules for what shows and when are one pure file,
`src/lib/adminMessages.js`; every form runs its action through `useReportedAction` and draws no
result of its own (a test fails if one does).

- **An error is never lost.** When another message takes the strip, the error is
  written again in red beside its own form (`<HeldError />`) until its × or until
  the same action is tried again. Nothing is shown twice.
- **The strip is outside each row's form**, so a result survives its row
  disappearing (Remove, Hide, Retire).
- **Standing facts stay in the page**: a table that could not be read, a missing
  key, results due, a quiet source, "Unsaved changes".
- **Today's Five** keeps its full list of problems beside the form and sends the
  strip one line.
- **Removing someone's access** shows its message once (it arrives as
  `?done=removed`, shown, then taken out of the address so a reload is silent).

## The checks

`src/lib/alphireUx.test.mjs`, part of `npm run verify`, fails when:

- a shared value in `admin.css` differs from the recorded one (the failure names it),
- the recorded shared values no longer match the fingerprint below,
- a look name has no value, or a shared name sits in the look block,
- a text colour on its background is under 4.5 to 1 (the failure names the pair),
- a border or dividing line is under 4.5 to 1 on any admin background (PP-91),
- a rule in `admin.css` does not start with `.alphire-admin`,
- a colour is typed into a file under `src/app/admin/` outside the look block,
- an admin file carries a `style` attribute, or `admin.css` uses `!important`, `opacity` or `@media` (PP-85),
- the filter bar can wrap, or a title's line has more than one sentence or runs over 150 characters (PP-85).

Changing a look value to another readable colour passes; changing a shared
value fails. The listed exceptions to the last check: none.

The tests in `src/lib/alphireUx.test.mjs` fail for an admin `<button>` with no
kind, a box with no label around it, a box that sets its own width, a button
kind that lost its hover or disabled look, and a form that sends a different
set of fields than the ones recorded in `src/lib/adminFormFields.json` (change
that file in the same pull request when a form really gains a field).

## Rule by rule (PP-85)

The audit of every admin screen against sections 0 to 10 of the rulebook. **Met** means the rule holds on every screen; **Exception** says why it does not; the last column says what keeps it true.

| Rule | Result | What holds it | What checks it |
|---|---|---|---|
| 0.1–0.5 | Met | PressPlay is an own-look app: shared values recorded, look values its own, set in one block | alphireUx.test (fingerprint, shared values, look names, contrast) |
| 1.1–1.3 | Met | Titles, headings, buttons, menu, column labels and field labels in Title Case | Review of every screen; the title and note checks in alphireUx.test cover titles |
| 1.4 | Exception | No automatic count of labels yet; Title Case is checked by reading, in this audit | Review (PP-85) |
| 2.1 | Met | No literal colour in a rule or file; sizes come from names. Literals left are borders, `var()` fallbacks and limits (`10rem` column floor, `10rem` menu, `360px` dialog floor, `1rem` public-look text) | alphireUx.test (typed-in colour check) |
| 2.2 | Met | Shared block never edited by hand | alphireUx.test (fingerprint) |
| 2.3 | Met | Every colour is a name in the look block | alphireUx.test (typed-in colour check) |
| 2.4 | Met | Every text and background pair is 4.5 to 1 or better; darker blue and green used where the brand colour is too pale (table above) | alphireUx.test (contrast check) |
| 2.5 | Exception | The font is PressPlay's own, Inter, not Alphire's system font (0.3) | alphireUx.test (look names) |
| 2.6 | Met | PressPlay's own names (`--blue-deep` etc.) are in the look block | alphireUx.test |
| 2.7 | Met, with one exception | Dashboard pods have a 2px border, not 1px, at Dane's request (PP-94); every border and dividing line is `--border-strong`, `#536272`, at least 4.5 to 1 on every admin background (PP-91) | alphireUx.test (no border is light grey); looked at in a browser |
| 3.1, 3.2 | Met | Every button takes `btn` plus one kind | alphireUx.test (button kinds, colours) |
| 3.3, 3.4 | Met | Two heights and the shared shape, set once in admin.css; every worded button in a table row is `btn-sm` (Hide, Unhide, Block, Unblock, Change) | alphireUx.test (four kinds and two sizes) |
| 3.5 | Met | Disabled is a colour; no `opacity` | alphireUx.test (no opacity) |
| 3.6 | Met | One `:focus-visible` ring for the admin | Review of admin.css |
| 3.7 | Met | Blue only for the title row's main action and Sign In | alphireUx.test (at most one blue button) |
| 3.8 | Met | Remove and Remove Access are icon buttons with an `aria-label` | adminTables.test, alphireUx.test (dialog and held error wrap) |
| 3.10 | Exception | Hide, Unhide, Block, Unblock and Change are worded buttons in rows: a word says which of two opposite actions it is, which an icon would not. Only the removes are icons | Review |
| 3.9 | Met | Confirm dialog's go-ahead colours follow it | adminDialogs.test |
| 3.11 | Met | Only the table heading's sort button draws itself; listed under Exceptions | alphireUx.test (`BUTTON_EXCEPTIONS`) |
| 4.1 | Met | Every screen draws one `<h1>` through `TitleRow`; the page preview's `<h1>` is the public page's own (an exception: public content) | alphireUx.test (one title row; plain and template notes both read) |
| 4.2 | Met | Plain names, with a trail where pages nest | Review of every screen |
| 4.3 | Met | At most one line under the title, one sentence, 150 characters or fewer (Players and Stories had a second line; PP-85 merged it) | alphireUx.test (one title row; plain and template notes both read) |
| 4.4, 4.5 | Met | Heading sizes and weights from the shared names; no pill headings | Review of admin.css |
| 4.6 | Not used | No toolbar sits under a title; every filter bar is above its table | Review |
| 5.1–5.3 | Not used | The admin has no tabs; the side menu is a list of links with the open page marked | Review |
| 6.1 | Met | A label around every box; an `aria-label` on each right-answer radio | alphireUx.test (every box is labelled; radio names) |
| 6.2, 6.3 | Met | Label beside a short setting, above a text box; left aligned | alphireUx.test (labels); review |
| 6.4 | Met | Width classes `w-number`, `w-short`, `w-long`; no width set inline | alphireUx.test (no box as wide as its screen) |
| 6.5 | Met | One box style; no coloured glow | Review of admin.css |
| 6.6 | Met | Label and box in a grid, from the stylesheet; looked at in a headless browser at 1440 and 1024 wide, as admin and editor, on a stand-in with made-up data (see the pull request) | Browser look, alphireUx.test |
| 6.7, 6.8 | Met | Check controls have their label on the right; a label wraps one control | alphireUx.test (labels) |
| 6.9 | Met | Lists for known answers; Clear on every filter | adminTables.test; review |
| 6.10 | Exception | No wrapping setting yet (the rulebook says it is built later); labels use the default, up to two lines | Review |
| 7.1, 7.2 | Met | One strip; an error stays until its ×; a Save shows a small card (exception below for sticking in place) | adminMessages.test, alphireUx.test |
| 7.3, 7.4 | Met | Errors name the thing; empty lists say what they would hold | Review of every screen |
| 7.5 | Met | Removals ask first, naming what will happen | adminDialogs.test |
| 7.6 | Met | Cells shorten between words, never a name | adminTables.test |
| 7.7 | Met | One place per fact, Cancel closes without saving | adminDialogs.test |
| 7.8 | Met | No old screen is left reachable | Review of the routes |
| 8.1–8.3 | Met | One shared table, wrap, fixed heading row | adminTables.test; alphireUx.test |
| 8.4 | Met | Page never scrolls sideways; `min-width: 0` on the boxes around a table | Review of admin.css |
| 8.5 | Met | Names never cut; actions in the last column and in one row (a row's buttons never wrap; only a held error drops to its own line under all of them, at least 12rem wide so it can be read), looked at in a browser at 1024 and 1440 on Users, Stories, Games and Players with an error held | adminTables.test |
| 8.6, 8.7 | Met | Search and sort buttons with `aria-sort` | adminTables.test |
| 8.8 | Met | Each list takes the shared table's shape | adminTables.test (no page writes a `<table>`) |
| 8.9 | Met | No `style` attribute anywhere under `src/app/admin/` (ten were removed in PP-85) | alphireUx.test (no style attribute) |
| 8.10 | Met | Filter bars set to never wrap, with Search at least 16 characters wide (PP-85). The **Filters** button for too little room is not built: today's bars hold at most two lists, a search and a button | alphireUx.test (never wraps) |
| 9.1–9.3 | Met | One shared dialog | adminDialogs.test |
| 10.1 | Met | Lucide icons, stroke width 1 | adminTables.test |
| 10.2 | Met | No `!important` | alphireUx.test (no !important) |
| 10.3 | Met | `overflow-wrap: anywhere` on long cells, notes and dialog text | Review of admin.css |
| 10.4 | Met | No `@media` rules | alphireUx.test (no @media) |
| 10.5 | Met | No section opens and closes; nothing rewrites its own HTML | Review of the code (search for `details`, `aria-expanded`, `innerHTML`) |
| 10.6 | Met | Real buttons and links; no images in the admin | Review |
| 10.7 | Met | Public content in the page preview is wrapped in `.public-look` | Review of admin.css |
| 10.8 | Met | Focus, hover and selection each have a designed look | Review of admin.css |
| 10.9 | Met | The dashboard is a set of pods (PP-94): the three counts side by side, the rest in an auto-fitting grid, each pod's words and figures in a list or a row, so no tall card holds a few words | Review; looked at in a browser |
| 10.10 | Not decided | Phones are not covered by the rulebook yet; nothing new was added for them | Review |

How it was audited: every rule above was read against the code of each screen listed in the PP-85 ticket, and the checks named in the last column run in `npm run verify`. See the pull request for what was opened in a browser.

## Recorded version

- alphire-ux commit: `645b647abfc026788b9220ad39cb2d42da56ae8b`
- SHA-256 of the shared values: `28cdbcdb4f4adce3aba5e7020130406829c1603a11b9fbd6aae36280e34d3452`

The SHA-256 is of the lines `name: value;` (one per shared value, in the order
of alphire-ux's `css/tokens.css`, with a newline after each, comments and white
space tidied), which the test's `fingerprint()` function makes. The look values
are not in it.

## Taking newer values

1. In the alphire-ux checkout, `git pull`, and note `git rev-parse HEAD`.
2. Rebuild the **shared** values (sizes, spacing; not colours, font or corners)
   from its `css/tokens.css` into `src/lib/alphireTokens.json` and the block
   between the two `alphire-ux tokens` comments in `admin.css` (the same names
   and values, under `.alphire-admin` instead of `:root`; never edited by hand).
   A new colour, font or corner name goes in the `PressPlay look` block with a
   PressPlay value, and in `LOOK_NAMES` in the test.
3. Put the new commit and the new fingerprint (run `fingerprint()` on the JSON)
   into `src/lib/alphireUx.test.mjs` and this file.
4. Open the admin home page and one list in a browser; run `npm run verify`.

## Exceptions

- **The strip stays in view instead of scrolling to the top (7.2, PP-82).** It is
  sticky at the top of the page area, so a row's message is visible where the
  reader is, and a Save never moves their place. A jump to the top was sent back
  on Spirality.
- **The sign-in, register and accept pages keep their error beside the form
  (7.1, PP-82).** They have no admin frame yet, so no strip.
- **A Save's card fades by turning transparent** (a half-second colour change),
  because `admin.css` allows no `opacity` and no `@keyframes` (3.5).

No typed-in colour exceptions yet. Add each one here, with the reason, and to
`COLOUR_EXCEPTIONS` in the test if it is a typed-in colour.

## Dialogs (PP-83)

Alphire UX 9.1 to 9.3. **One shared dialog**, `src/app/admin/ConfirmDialog.jsx`,
asks before approving a satire game, Unpublish, Retire, removing a player and
Remove Access. Nothing in the admin uses the browser's own `confirm(`, `alert(`
or `prompt(` any more (`src/lib/adminDialogs.test.mjs` fails if one comes back).

- It is the browser's modal `<dialog>`: as wide as its words (`width:
  max-content`, never fixed), text no wider than 56ch, `--bg-surface` behind it,
  a corner × and Escape to close. While it is open the keyboard cannot leave it,
  and when it closes, or once the step it started ends, the keyboard goes back to the button that opened it.
- Each question names the game or person and says what will happen. The satire
  question still says every invented headline has been read.
- The go-ahead's colour follows 3.9: Retire and the removals red, Approve and
  Publish green, Unpublish blue; Cancel is white and has the keyboard first.
- Cancel, × and Escape change nothing. The button on the page only opens the
  dialog; only the go-ahead inside it sends the form.
- The server refuses a removal that did not come through the dialog: a player's
  removal and now Remove Access both need `confirm=yes`.
- Publish and Hide, which never asked, still do not. Removing a block in the
  page editor is not saved until Save is pressed, so it does not ask.

## Tables (PP-84)

Alphire UX 8.1 to 8.9, 3.8, 3.10 and 10.1 to 10.3. **One shared table**,
`src/app/admin/AdminTable.jsx`, draws Stories, Sources, Pages, Reader
Questions (`/admin/questions`, PP-99), Community Events (`/admin/events`, PP-100), Users and Players. No page writes a `<table>` of its own (a test fails if one does).

- **The look (8.1 to 8.4):** a navy heading row with bold white text, left
  aligned, that stays fixed while the rows scroll, in a `.table-wrap` with a 1px
  border that scrolls inside itself (at most `max(20rem, 100vh - 10rem)` tall).
  The page never scrolls sideways. Headings and short cells never break inside a
  word (`white-space: nowrap` on headings and dates, the sort icon never
  shrinks); only a column marked `long` (a headline, title, name or email) wraps a
  40-character word (`overflow-wrap: anywhere`, 10.3) and keeps a 10rem minimum
  width, so the wrap scrolls inside itself instead of squeezing a column.
- **Sorting (8.7):** each heading is a button inside its cell, and the cell
  carries `aria-sort`. A number or date column starts highest or newest first, a
  text column A to Z; pressing it again flips it. Stories opens highest score
  first. The rules are in `src/lib/adminTables.js`.
- **Search (8.6):** Stories, Pages and Users have a search box and a Clear
  button, in the form Players already had. **Stories' search covers only the 50
  stories listed, and says so beside the box**; Pages and Users list everything
  stored, so their search covers all of it. Players keeps its own search (it asks
  the server, so it covers every player).
- **A quiet source** (Sources) is marked by the words in its Status cell as well
  as the pale amber row.
- **Row actions (3.8, 3.10):** Remove (Players) and Remove Access (Users) are
  Lucide icons (stroke width 1) in a small square red button with an
  `aria-label`, in the last column. The class `btn-icon` squares a button, and it
  still takes a kind.
- **Games** stays a list of cards in the shared card style. Its type and status
  links became two labelled lists and a Clear button in a form that sends
  `?type=` and `?status=`, so the page's address still holds the choice and the
  dashboard's links still open it filtered.
- **No `style=""`** on these screens (8.9).

Exceptions (3.11):

- **Publish, Hide, Unhide, Block, Unblock and Change stay small word buttons.**
  An icon would not make clear which way each one goes.
- **A heading's sort button draws itself.** `AdminTable.jsx` is listed in
  `BUTTON_EXCEPTIONS` in `src/lib/alphireUx.test.mjs`, with the reason.
