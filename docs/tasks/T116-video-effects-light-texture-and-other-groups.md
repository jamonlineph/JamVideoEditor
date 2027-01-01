# T116: Video effects: Light, Texture and Other groups

**Milestone:** M1 Creative library · **Size:** Large · **Branch:** `task/t116-video-effects-light-texture-and`

**Needs first:** [T114](T114-video-effects-punch-in-zoom-and-camera-feel-groups.md) Video effects: Punch-in / Zoom and Camera Feel groups

## Goal

All 19 effects in these groups.

## Items to build

In `docs/EDITS-PARITY-CATALOG.md`: **Video effects → Light, Texture, Other documented**. Build every row marked Tune or New. Rows marked Have only need the Edits name as a search alias.

## What to do

- Draw flares, rays and sparkles with shaders, not image files.
- Limit Strobe, Flicker and Flash pulse to three flashes per second by default. Show a warning about photosensitive viewers above that.

## Main files

`packages/core/src/catalog/`, `packages/renderer/src/shaders.ts`

## Done when

Every item in the catalog section has an approved picture, stays within the frame budget, and can be found by name. The checklist marks each one **Done**.

## How the owner checks it

Download `look-gallery` from the run's Artifacts and compare each picture with its description. Then try three of them on your phone.
