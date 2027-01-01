# T105: Filters: Natural, Warm and Cool groups

**Milestone:** M1 Creative library · **Size:** Medium · **Branch:** `task/t105-filters-natural-warm-and-cool-gr`

**Needs first:** [T008](T008-picture-tests-and-a-gallery-you-can-look-at.md) Picture tests and a gallery you can look at, [T015](T015-one-library-panel-for-every-kind-of-look.md) One library panel for every kind of look

## Goal

All 21 filters in these groups.

## Items to build

In `docs/EDITS-PARITY-CATALOG.md`: **Filters → Natural, Warm, Cool**. Build every row marked Tune or New. Rows marked Have only need the Edits name as a search alias.

## What to do

- Extend filter data so a look can include curves and split toning (wheels), not only sliders. Fold them in `ResolvedColor`.
- New filters start at 50% intensity. Check skin tones on light, medium and dark samples.

## Main files

`packages/core/src/catalog/`, `packages/core/src/render/scene.ts`

## Done when

Every item in the catalog section has an approved picture, stays within the frame budget, and can be found by name. The checklist marks each one **Done**.

## How the owner checks it

Download `look-gallery` from the run's Artifacts and compare each picture with its description. Then try three of them on your phone.
