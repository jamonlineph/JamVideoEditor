# T306: Voice effects

**Milestone:** M3 Colour, sound and captions · **Size:** Medium · **Branch:** `task/t306-voice-effects`

**Needs first:** [T305](T305-whole-track-sound-tools-and-master-volume.md) Whole-track sound tools and master volume

## Goal

At least 15 effects in Music, Voice and Singing groups.

## What to do

- Include Echo, Lo-Fi, Demon, Alien and Helium. Add originals such as Radio, Megaphone, Robot, Cave, Hall, Underwater, Telephone, Whisper, Chorus and Vinyl.
- Build with FFmpeg filters that the Android build has; check each one on the emulator. Add a strength slider.
- Preview and export must sound the same. Echo may ring out past the clip's end.

## Main files

`packages/core/src/catalog/`, `packages/engine/src/audio/mix.ts`, `packages/mcp/src/tools/audio.ts`, `apps/desktop/src/ui/inspector/PanelBody.tsx`

## Done when

Helium raises and Demon lowers the measured pitch without changing length.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Record your voice and try each effect.
