# T119: Cutout effects

**Milestone:** M1 Creative library · **Size:** Large · **Branch:** `task/t119-cutout-effects`

**Needs first:** [T010](T010-effect-recipes-part-2-drawing-them.md) Effect recipes, part 2: drawing them, [T014](T014-earlier-frames-for-trail-effects.md) Earlier frames for trail effects

## Goal

All 13 effects that apply to a cut-out subject.

## Items to build

In `docs/EDITS-PARITY-CATALOG.md`: **Cutout effects → All**. Build every row marked Tune or New. Rows marked Have only need the Edits name as a search alias.

## What to do

- Let the subject pass separate subject and background, fill the hole behind a moving subject from blurred surroundings, then move the subject.
- Reuse the existing mask tracks in `packages/engine/src/vision/`.

## Main files

`packages/renderer/src/shaders.ts`, `packages/renderer/src/compositor.ts`, `packages/mcp/src/tools/vision.ts`

## Done when

Every item in the catalog section has an approved picture, stays within the frame budget, and can be found by name. The checklist marks each one **Done**.

## How the owner checks it

Download `look-gallery` from the run's Artifacts and compare each picture with its description. Then try three of them on your phone.
