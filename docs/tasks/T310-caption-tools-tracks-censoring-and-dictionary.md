# T310: Caption tools: tracks, censoring and dictionary

**Milestone:** M3 Colour, sound and captions · **Size:** Medium · **Branch:** `task/t310-caption-tools-tracks-censoring-a`

**Needs first:** [T109](T109-caption-styles-clean-soft-and-typewriter-groups.md) Caption styles: Clean, Soft and Typewriter groups

## Goal

Better automatic captions with less fixing.

## What to do

- Choose which tracks are captioned. Transcription keeps running while you edit.
- Dictionary: names and replacements, applied to every new transcript, with an option for existing ones. Changes keep word timing.
- Censoring: a word list for English, Spanish and Filipino that the user can edit. Show asterisks and optionally play a beep.

## Main files

`packages/engine/src/transcript/service.ts`, `packages/mcp/src/tools/transcript.ts`, `packages/engine/src/workspace.ts`, `apps/desktop/src/ui/inspector/TextPanels.tsx`

## Done when

Tests cover each option and check that transcripts in the saved project stay uncensored.

## How the owner checks it

Add your name to the dictionary and generate captions.
