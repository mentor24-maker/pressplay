# Alphire UX in PressPlay

PressPlay's **admin screens** (everything under `/admin`) follow the Alphire UX
rulebook, the one set of rules every Alphire app's screens share: how a screen
works, its sizes and its spacing. Each app keeps **its own colours, font and
corners** (Dane, 2026-12-25: "shared rules but let each app keep its own
colors"), so the admin is recognisably PressPlay: its navy, its blue, its Inter
font. The **public site** does not follow the rulebook: it has a brand of its
own and is left exactly as it was.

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
| 8. Tables | `src/app/admin/AdminTable.jsx`: one look, sort buttons, search | PP-84 |

Messages (7) are in (PP-82), dialogs (9) are in (PP-83) and tables (8) are in (PP-84), all below.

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
  corners. PressPlay's own, taken from the palette in `globals.css` (`--navy`,
  `--blue`, `--paper`, `--line`, `--muted` and the Inter font). Change them
  freely, as long as text stays readable (below).

Also:

- `src/lib/alphireTokens.json` is the recorded copy of the shared values, used
  by the test.
- `globals.css` (the public site's stylesheet) is not edited. Where it reaches
  into the admin (`h1`, `.sub`, links, `.btn`, `.story`, `.chip`, `.meta`,
  `.setup`, the focus ring), `admin.css` overrides it inside the admin class.
- No colour is typed into a file under `src/app/admin/` outside the look block;
  use a name (`var(--border-light)`).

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
- a rule in `admin.css` does not start with `.alphire-admin`,
- a colour is typed into a file under `src/app/admin/` outside the look block.

Changing a look value to another readable colour passes; changing a shared
value fails. The listed exceptions to the last check: none.

The tests in `src/lib/alphireUx.test.mjs` fail for an admin `<button>` with no
kind, a box with no label around it, a box that sets its own width, a button
kind that lost its hover or disabled look, and a form that sends a different
set of fields than the ones recorded in `src/lib/adminFormFields.json` (change
that file in the same pull request when a form really gains a field).

## Recorded version

- alphire-ux commit: `648c593cd33138be1b38d6eaa78cfc1c0d451b41`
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
`src/app/admin/AdminTable.jsx`, draws Stories, Sources, Pages, Users and
Players. No page writes a `<table>` of its own (a test fails if one does).

- **The look (8.1 to 8.4):** a navy heading row with bold white text, left
  aligned, that stays fixed while the rows scroll, in a `.table-wrap` with a 1px
  border that scrolls inside itself (at most `max(20rem, 100vh - 10rem)` tall).
  The page never scrolls sideways. Headings and short cells never break inside a
  word (`white-space: nowrap` on headings and dates, the sort icon never
  shrinks); only a column marked `long` (a headline, title, name or email) wraps a
  40-character word (`overflow-wrap: anywhere`, 10.3) and keeps a 14rem minimum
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
