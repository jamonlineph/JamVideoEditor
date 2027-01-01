# T008: Picture tests and a gallery you can look at

**Milestone:** M0 Foundations · **Size:** Medium · **Branch:** `task/t008-picture-tests-and-a-gallery-you`

**Needs first:** [T007](T007-restructure-the-catalog-for-groups-search-words-and-hundreds.md) Restructure the catalog for groups, search words and hundreds of items

## Goal

Every look has an approved picture, and you can review new ones without reading code.

## Today

`packages/engine/test/render.test.ts` checks a few pixels. Nothing covers the whole catalog.

## What to do

- Add `scripts/gallery.mjs`. It renders every catalog item on an original sample picture at fixed times (effects at 10%, 50% and 90%; transitions at 25%, 50% and 75%) and writes one contact sheet per group, with names.
- Store small approved pictures under `packages/renderer/test/approved/`. Compare with a tolerance, because GPUs differ slightly.
- Add `npm run gallery` and `npm run gallery:approve`. Approving must be a deliberate step that shows up in the pull request.
- Upload the sheets as a CI artifact called `look-gallery`. Record the time per frame of each item and warn when one is over budget.
- Split the work so CI takes at most three more minutes.

## Main files

`scripts/gallery.mjs`, `packages/renderer/test/`, `.github/workflows/build-apps.yml`, `package.json`

## Done when

Changing one shader constant makes the matching picture test fail.

## How the owner checks it

Download `look-gallery` from the run's Artifacts and look at the sheets.
