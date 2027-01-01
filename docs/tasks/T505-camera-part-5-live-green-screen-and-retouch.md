# T505: Camera, part 5: live green screen and retouch

**Milestone:** M5 Camera · **Size:** Large · **Branch:** `task/t505-camera-part-5-live-green-screen`

**Needs first:** [T504](T504-camera-part-4-hdr-and-live-filters.md) Camera, part 4: HDR and live filters, [T304](T304-retouch.md) Retouch

## Goal

Replace your background and smooth skin while filming.

## What to do

- Start with a trial: measure how fast the person mask runs on a mid-range phone, and report it in the issue before building the rest.
- If it is fast enough, show the effect live. Record the clean video and a mask, so both effects can be changed later.
- If it is not, show a rough preview and do the quality work after recording.

## Main files

`apps/android/src/app/jamcut/studio/`, `packages/engine/src/vision/`

## Done when

The preview keeps at least 24 frames a second on the owner's phone, or uses the rough mode.

## How the owner checks it

Film with a beach picture as your background.
