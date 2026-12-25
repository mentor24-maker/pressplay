# Alphire UX in PressPlay

PressPlay's **admin screens** (everything under `/admin`) follow the Alphire UX
rulebook, the one set of rules every Alphire app's screens share. The **public
site** does not: it has a brand of its own and is left exactly as it was.

Cite a rule as "Alphire UX 4.1". The rulebook lives in the private alphire-ux
repository (on the Mini at `/Users/daneofearth/WebApps/alphire-ux/docs/RULEBOOK.md`).
This repository is public, so the rulebook's text and files are not copied
here; only the base values, which the admin stylesheet needs, are.

## What the admin takes so far

| Rulebook section | Where it shows | Ticket |
|---|---|---|
| 1. Capital letters | Titles, headings, the menu, the main buttons and the tab title are in Title Case | PP-80 |
| 2. Base values | `src/app/admin/admin.css` | PP-80 |
| 4. The title row | `src/app/admin/TitleRow.jsx`: a trail, one `<h1>`, the main button at the right, at most one line under it | PP-80 |

Buttons (3), form boxes (6), messages (7), tables (8) and dialogs (9) follow in
later tickets of the same series. Until they land, the admin's older styles for
them stay.

## Where the values live

- `src/app/admin/admin.css` sets every Alphire value as a CSS custom property
  **on the `.alphire-admin` class**, which wraps the admin frame
  (`src/app/admin/layout.jsx`). Never in `:root` and never on a bare tag:
  Next.js keeps a loaded stylesheet when a reader moves on to a public page, so
  a loose rule would change what players see. Every rule in the file starts with
  `.alphire-admin`.
- `src/lib/alphireTokens.json` is the recorded copy of the values, used by the
  test.
- `globals.css` (the public site's stylesheet) is not edited. Where it reaches
  into the admin (`h1`, `.sub`, links, `.btn`, `.story`, `.chip`, `.meta`,
  `.setup`, the focus ring), `admin.css` overrides it inside the admin class.
- No colour is typed into a file under `src/app/admin/`; use a token
  (`var(--border-light)`). A new colour no token covers goes in an app group of
  its own after the Alphire values, named (Alphire UX 2.6).

## Public content inside the admin

The page preview (`/admin/pages/[id]/preview`) draws a public page inside the
admin frame, and it must look like the public page. It is wrapped in
`.public-look`; every `admin.css` rule that could reach it is written
`:not(.public-look *)`, and `.public-look` restores the public page's font,
colour and background. Anything else that shows public content in the admin
wraps it the same way.

## The checks

`src/lib/alphireUx.test.mjs`, part of `npm run verify`, fails when:

- a value in `admin.css` differs from the recorded one (the failure names it),
- the recorded values no longer match the fingerprint below,
- a rule in `admin.css` does not start with `.alphire-admin`,
- a colour is typed into a file under `src/app/admin/`.

The listed exceptions to the last one: none.

## Recorded version

- alphire-ux commit: `648c593cd33138be1b38d6eaa78cfc1c0d451b41`
- SHA-256 of the values: `4d1dca5fa8ead98f10332b5977f7b5d31ea41b4e6059a873565e2acbe89bd0d2`

The SHA-256 is of the lines `name: value;` (one per value, in the order of
alphire-ux's `css/tokens.css`, with a newline after each, comments and white
space tidied), which the test's `fingerprint()` function makes.

## Taking newer values

1. In the alphire-ux checkout, `git pull`, and note `git rev-parse HEAD`.
2. Rebuild the values from its `css/tokens.css` into `src/lib/alphireTokens.json`
   and the block between the two `alphire-ux tokens` comments in `admin.css`
   (the same names and values, under `.alphire-admin` instead of `:root`; never
   edited by hand).
3. Put the new commit and the new fingerprint (run `fingerprint()` on the JSON)
   into `src/lib/alphireUx.test.mjs` and this file.
4. Open the admin home page and one list in a browser; run `npm run verify`.

## Exceptions

None yet. Add each one here, with the reason, and to `COLOUR_EXCEPTIONS` in the
test if it is a typed-in colour.
