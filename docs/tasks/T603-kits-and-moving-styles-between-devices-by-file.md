# T603: Kits, and moving styles between devices by file

**Milestone:** M6 Templates and planning · **Size:** Medium · **Branch:** `task/t603-kits-and-moving-styles-between-d`

**Needs first:** [T120](T120-text-panel-with-four-tabs-and-full-caption-controls.md) Text panel with four tabs and full caption controls, [T302](T302-before-after-saved-looks-and-apply-all-for-colour.md) Before/after, saved looks and Apply All for colour

## Goal

Keep your colours, text styles, caption styles, fonts, looks and sounds as one brand kit.

## Today

A `brand` folder holds fonts, music and sound effects.

## What to do

- Add kits with a default kit for new projects. Show kit colours and styles first in the pickers.
- Export and import one `.jamkit` file through Android's share sheet (Quick Share works offline). Merge without overwriting; ask on conflicts. Check imported files carefully.
- There is no account, no server and no automatic sync, by decision.

## Main files

`packages/engine/src/workspace.ts`, new `packages/mcp/src/tools/kits.ts`, new `apps/desktop/src/ui/Kits.tsx`

## Done when

A kit made on one workspace works in another, including a custom font.

## How the owner checks it

Make a kit on the phone and send it to the Googlebook.
