# T309: Starter music

**Milestone:** M3 Colour, sound and captions · **Size:** Medium · **Branch:** `task/t309-starter-music`

**Needs first:** [T307](T307-sound-effects-library-generator-and-first-60.md) Sound effects library: generator and first 60

## Goal

About 20 tracks you can use freely, offline.

## What to do

- Use code-generated loops, or public-domain (CC0) tracks. Record the source and licence of each in `docs/ASSETS.md`. If a licence is unclear, leave the track out.
- Tag mood and tempo, store beat times, and make loops seamless. Keep the total under 30 MB.

## Main files

`packages/core/src/catalog/`, `apps/desktop/src/ui/Dock.tsx`, `docs/ASSETS.md`

## Done when

Each track's stored beats match detection within 30 ms.

## How the owner checks it

Add a track, and check that the beat markers match what you hear.
