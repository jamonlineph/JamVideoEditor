# T307: Sound effects library: generator and first 60

**Milestone:** M3 Colour, sound and captions · **Size:** Large · **Branch:** `task/t307-sound-effects-library-generator`

**Needs first:** [T015](T015-one-library-panel-for-every-kind-of-look.md) One library panel for every kind of look

## Goal

A built-in sound library that works offline.

## Today

Only sounds you put in `brand/sfx` appear.

## What to do

- Write a generator script that makes sounds with code, always with the same result. Store them as Opus.
- Include every documented sound: Pop, Pop (cartoon), Lip pop (sharp), Whoosh (airy), Ding (bubbly), Arrow impact, Riser (braam), Boing, Beep (machine), Beep, Double beep.
- Add bass drops, booms, fireworks, punchline, slide whistle, soft ASMR and summer themes, sorted into Pop, Whoosh, Ding, Impact, Comic, Beep, Cinematic and Ambient.
- Show waveform, length, search, Saved and Recents in the shared library panel. Tapping plays a sound.

## Main files

new `scripts/make-sfx.mjs`, `packages/core/src/catalog/`, `apps/desktop/src/ui/Dock.tsx`, `packages/mcp/src/tools/audio.ts`

## Done when

60 sounds, under 6 MB, none silent or clipped. Running the script again gives the same files.

## How the owner checks it

Listen through the library and note any you dislike.
