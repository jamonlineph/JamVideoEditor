# T701: HDR, part 1: 16-bit rendering

**Milestone:** M7 HDR and final check · **Size:** Large · **Branch:** `task/t701-hdr-part-1-16-bit-rendering`

**Needs first:** [T010](T010-effect-recipes-part-2-drawing-them.md) Effect recipes, part 2: drawing them, [T013](T013-richer-text-styles.md) Richer text styles

## Goal

The renderer can keep HDR brightness and colour.

## Today

Working textures are 8-bit (`RGBA8` in `compositor.ts`), and HDR footage becomes standard range on import.

## What to do

- Add a project setting: SDR or HDR (HLG). SDR projects keep the 8-bit path and its speed, and look the same.
- For HDR, use 16-bit float targets, choose one working colour space, and write it down in `docs/HDR.md`.
- First check that the WebView on the Googlebook and phone supports float render targets, and report the result in the issue.

## Main files

`packages/renderer/src/compositor.ts`, `packages/renderer/src/shaders.ts`, `packages/core/src/schema.ts`

## Done when

A grey ramp above standard white survives the whole renderer, and all SDR pictures still match.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Ordinary projects look and run the same as before.
