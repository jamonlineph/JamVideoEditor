# T108: Caption styles: Word Highlight and Pop groups

**Milestone:** M1 Creative library · **Size:** Medium · **Branch:** `task/t108-caption-styles-word-highlight-an`

**Needs first:** [T012](T012-text-that-animates-by-letter-word-or-line.md) Text that animates by letter, word or line, [T013](T013-richer-text-styles.md) Richer text styles

## Goal

All 18 caption styles in these groups.

## Items to build

In `docs/EDITS-PARITY-CATALOG.md`: **Caption styles → Word Highlight, Pop**. Build every row marked Tune or New. Rows marked Have only need the Edits name as a search alias.

## What to do

- Add the `marker` and `hardcut` caption modes. In `box` mode, let the box slide between words.

## Main files

`packages/core/src/catalog/text.ts`, `packages/renderer/src/raster.ts`

## Done when

Every item in the catalog section has an approved picture, stays within the frame budget, and can be found by name. The checklist marks each one **Done**.

## How the owner checks it

Download `look-gallery` from the run's Artifacts and compare each picture with its description. Then try three of them on your phone.
