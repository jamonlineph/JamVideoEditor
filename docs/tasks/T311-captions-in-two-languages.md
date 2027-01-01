# T311: Captions in two languages

**Milestone:** M3 Colour, sound and captions · **Size:** Medium · **Branch:** `task/t311-captions-in-two-languages`

**Needs first:** [T310](T310-caption-tools-tracks-censoring-and-dictionary.md) Caption tools: tracks, censoring and dictionary

## Goal

Show a second language under the first.

## Today

Captions have one line of text.

## What to do

- Add an optional translation with its own style to each caption.
- The translation comes from the user, from an imported .srt, or from a connected agent using a new `setCaptionTranslations` tool. The app has no translation model and contacts no service.
- Keep the translation when captions are split or merged, and mark it as needing review.
- Export either language or both as .srt and .vtt.

## Main files

`packages/core/src/schema.ts`, `packages/core/src/transcript/`, `packages/mcp/src/tools/text.ts`, `packages/renderer/src/raster.ts`

## Done when

A picture test shows both lines, including Japanese.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Ask your connected AI: "translate my captions to Tagalog and show both".
