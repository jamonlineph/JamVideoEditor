# T117: Video effects: Frame, Collage and Tunnel groups

**Milestone:** M1 Creative library · **Size:** Medium · **Branch:** `task/t117-video-effects-frame-collage-and`

**Needs first:** [T114](T114-video-effects-punch-in-zoom-and-camera-feel-groups.md) Video effects: Punch-in / Zoom and Camera Feel groups

## Goal

All 14 effects in these groups.

## Items to build

In `docs/EDITS-PARITY-CATALOG.md`: **Video effects → Frame, Collage, Tunnel**. Build every row marked Tune or New. Rows marked Have only need the Edits name as a search alias.

## What to do

- Frames must look right in every aspect ratio. Collages reuse one source frame and never decode the clip several times.

## Main files

`packages/core/src/catalog/`, `packages/renderer/src/shaders.ts`

## Done when

Every item in the catalog section has an approved picture, stays within the frame budget, and can be found by name. The checklist marks each one **Done**.

## How the owner checks it

Download `look-gallery` from the run's Artifacts and compare each picture with its description. Then try three of them on your phone.
