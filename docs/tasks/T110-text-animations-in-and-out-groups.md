# T110: Text animations: In and Out groups

**Milestone:** M1 Creative library · **Size:** Medium · **Branch:** `task/t110-text-animations-in-and-out-group`

**Needs first:** [T012](T012-text-that-animates-by-letter-word-or-line.md) Text that animates by letter, word or line

## Goal

All 22 text animations in these groups.

## Items to build

In `docs/EDITS-PARITY-CATALOG.md`: **Text animations → In, Out**. Build every row marked Tune or New. Rows marked Have only need the Edits name as a search alias.

## What to do

- Every one uses the duration the user sets. An out animation is often an in animation reversed; share the code.

## Main files

`packages/core/src/catalog/text.ts`, `packages/core/src/render/scene.ts`

## Done when

Every item in the catalog section has an approved picture, stays within the frame budget, and can be found by name. The checklist marks each one **Done**.

## How the owner checks it

Download `look-gallery` from the run's Artifacts and compare each picture with its description. Then try three of them on your phone.
