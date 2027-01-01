# T606: Automatic transitions

**Milestone:** M6 Templates and planning · **Size:** Medium · **Branch:** `task/t606-automatic-transitions`

**Needs first:** [T101](T101-transitions-zoom-and-slide-pan-groups.md) Transitions: Zoom and Slide & Pan groups, [T102](T102-transitions-flash-soft-and-wipe-shape-groups.md) Transitions: Flash, Soft and Wipe & Shape groups

## Goal

One button picks a fitting transition for each cut.

## What to do

- Use the existing shot detection, motion between clips, beats and pauses in speech. Leave cuts inside one talking shot alone.
- Offer Calm, Balanced and Energetic. Use at most three kinds per video. One undo step. It works without AI services.

## Main files

new `packages/engine/src/autoTransitions.ts`, `packages/mcp/src/tools/timeline.ts`, `apps/desktop/src/ui/Timeline.tsx`

## Done when

The same project always gives the same result.

## How the owner checks it

Press it on a travel video and on a talking video.
