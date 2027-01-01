# T114: Video effects: Punch-in / Zoom and Camera Feel groups

**Milestone:** M1 Creative library · **Size:** Medium · **Branch:** `task/t114-video-effects-punch-in-zoom-and`

**Needs first:** [T010](T010-effect-recipes-part-2-drawing-them.md) Effect recipes, part 2: drawing them, [T015](T015-one-library-panel-for-every-kind-of-look.md) One library panel for every kind of look

## Goal

All 12 effects in these groups.

## Items to build

In `docs/EDITS-PARITY-CATALOG.md`: **Video effects → Punch-in / Zoom, Camera Feel**. Build every row marked Tune or New. Rows marked Have only need the Edits name as a search alias.

## What to do

- Use smooth noise for Handheld, with a fixed seed so preview and export match. Zoom in slightly so edges never show.

## Main files

`packages/core/src/catalog/`, `packages/core/src/render/recipes.ts`

## Done when

Every item in the catalog section has an approved picture, stays within the frame budget, and can be found by name. The checklist marks each one **Done**.

## How the owner checks it

Download `look-gallery` from the run's Artifacts and compare each picture with its description. Then try three of them on your phone.
