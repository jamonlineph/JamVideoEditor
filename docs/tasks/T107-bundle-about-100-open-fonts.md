# T107: Bundle about 100 open fonts

**Milestone:** M1 Creative library · **Size:** Medium · **Branch:** `task/t107-bundle-about-100-open-fonts`

**Needs first:** [T007](T007-restructure-the-catalog-for-groups-search-words-and-hundreds.md) Restructure the catalog for groups, search words and hundreds of items

## Goal

A wide font choice that works offline, on phones too.

## Today

Four families are bundled. Many presets name Mac fonts that Android does not have, so they fall back to others.

## What to do

- Choose about 100 families under the SIL Open Font License or Apache 2.0: sans, serif, display, handwriting, typewriter, retro, comic, blackletter, script and seasonal. Include Japanese, Greek and Cyrillic.
- Store as WOFF2. Keep the total under 45 MB; choose one Japanese family, because those are large.
- Keep each licence file and list every font in `docs/ASSETS.md`.
- Group the font picker, and load a font only when it is shown or used.
- Do not add Instagram's own fonts or Filipe; they are not openly licensed.

## Main files

`packages/renderer/fonts/`, `packages/core/src/catalog/text.ts`, `packages/renderer/src/fonts.ts`, `apps/desktop/src/ui/TextStylePanel.tsx`

## Done when

Every catalog preset renders with a bundled font on Android. The app starts no slower than before.

## How the owner checks it

Browse the fonts on your phone in airplane mode.
