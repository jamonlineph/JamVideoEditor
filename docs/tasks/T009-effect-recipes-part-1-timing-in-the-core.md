# T009: Effect recipes, part 1: timing in the core

**Milestone:** M0 Foundations · **Size:** Medium · **Branch:** `task/t009-effect-recipes-part-1-timing-in`

**Needs first:** [T007](T007-restructure-the-catalog-for-groups-search-words-and-hundreds.md) Restructure the catalog for groups, search words and hundreds of items, [T008](T008-picture-tests-and-a-gallery-you-can-look-at.md) Picture tests and a gallery you can look at

## Goal

An effect can act at the start of a clip, at its end, across it, or in a loop, described by data.

## Today

Effects receive timeline time only. `EffectInstance` has an intensity and params but no timing.

## What to do

- Define a recipe type: a list of passes, each with envelopes that change scale, x, y, rotation, opacity, blur or a pass parameter.
- Envelope timing modes: `in`, `out`, `through`, `loop`, and `beat` (used in T118). Easing includes spring and overshoot.
- Evaluate envelopes in `packages/core/src/render/scene.ts` with clip-local time, as pure functions of time.
- Add optional `timing` to `EffectInstance` with a schema bump and migration. Old projects must render the same.
- Move effects from `scene.ts` into the layer as resolved values, so the renderer stays simple.

## Main files

`packages/core/src/schema.ts`, `packages/core/src/migrations.ts`, `packages/core/src/render/scene.ts`, new `packages/core/src/render/recipes.ts`

## Done when

Unit tests cover each timing mode, trimmed clips, sped-up clips and clips shorter than the effect.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Nothing visible changes.
