# T702: HDR, part 2: looks that behave in HDR

**Milestone:** M7 HDR and final check · **Size:** Large · **Branch:** `task/t702-hdr-part-2-looks-that-behave-in`

**Needs first:** [T701](T701-hdr-part-1-16-bit-rendering.md) HDR, part 1: 16-bit rendering

## Goal

Filters, LUTs, effects, text and blending look right in HDR projects.

## What to do

- Go through every pass and note whether it works on wide-range values. Fix those that clip at 1.0.
- Keep text and stickers at a comfortable white, not full HDR brightness. Convert SDR clips so they match.

## Main files

`packages/renderer/src/shaders.ts`

## Done when

Each catalog item has an HDR picture test or is listed as SDR only.

## How the owner checks it

Apply three filters to an HDR clip from your phone.
