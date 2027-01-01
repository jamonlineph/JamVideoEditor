# T118: Effects that follow the beat

**Milestone:** M1 Creative library · **Size:** Medium · **Branch:** `task/t118-effects-that-follow-the-beat`

**Needs first:** [T115](T115-video-effects-entrance-and-exit-groups.md) Video effects: Entrance and Exit groups, [T116](T116-video-effects-light-texture-and-other-groups.md) Video effects: Light, Texture and Other groups

## Goal

An effect can pulse with the music: Off, Less or More.

## Today

Beat markers are detected and shown, but effects ignore them.

## What to do

- Implement the `beat` timing mode from T009 using the project's `beatMarkers`. Less uses every second beat.
- Support Pulse zoom, Color pulse, Bounce, Exposure pulse, Flash pulse and Light pulse first.
- If there are no beats, offer to detect them from the music track.

## Main files

`packages/core/src/render/recipes.ts`, `apps/desktop/src/ui/inspector/EffectsPanel.tsx`

## Done when

A test moves a beat marker and the pulse moves with it.

## How the owner checks it

Add music, detect beats, apply Pulse zoom, and choose More.
