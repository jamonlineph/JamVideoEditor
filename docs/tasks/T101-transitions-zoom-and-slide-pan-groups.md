# T101: Transitions: Zoom and Slide & Pan groups

**Milestone:** M1 Creative library · **Size:** Medium · **Branch:** `task/t101-transitions-zoom-and-slide-pan-g`

**Needs first:** [T011](T011-transitions-with-settings.md) Transitions with settings, [T015](T015-one-library-panel-for-every-kind-of-look.md) One library panel for every kind of look

## Goal

All 16 transitions in the Zoom and Slide & Pan groups.

## Items to build

In `docs/EDITS-PARITY-CATALOG.md`: **Transitions → Zoom, Slide & Pan**. Build every row marked Tune or New. Rows marked Have only need the Edits name as a search alias.

## What to do

- Add the easing with overshoot and the motion blur they share, then each item as data.

## Main files

`packages/core/src/catalog/`, `packages/renderer/src/shaders.ts`

## Done when

Every item in the catalog section has an approved picture, stays within the frame budget, and can be found by name. The checklist marks each one **Done**.

## How the owner checks it

Download `look-gallery` from the run's Artifacts and compare each picture with its description. Then try three of them on your phone.
