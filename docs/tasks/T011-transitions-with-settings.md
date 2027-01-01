# T011: Transitions with settings

**Milestone:** M0 Foundations · **Size:** Medium · **Branch:** `task/t011-transitions-with-settings`

**Needs first:** [T009](T009-effect-recipes-part-1-timing-in-the-core.md) Effect recipes, part 1: timing in the core

## Goal

One shader serves many transitions through direction, angle, easing, softness and bounce.

## Today

A transition has only a type and a duration. Each look is its own branch in `transitionShader`.

## What to do

- Add optional `params` and `easing` to `TransitionSchema`, with a migration.
- Support easing with overshoot, and perspective drawing for 3D faces.
- Add defaults per catalog item, and expose the settings in `addTransition` and the Inspector.
- Keep the 18 existing types looking the same.

## Main files

`packages/core/src/schema.ts`, `packages/core/src/ops/transitions.ts`, `packages/renderer/src/shaders.ts`, `packages/mcp/src/tools/timeline.ts`

## Done when

A wipe at any angle works from one shader, and the approved pictures still match.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Add a Wipe, then change its direction in the Inspector.
