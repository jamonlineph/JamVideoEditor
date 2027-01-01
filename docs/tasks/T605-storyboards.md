# T605: Storyboards

**Milestone:** M6 Templates and planning · **Size:** Large · **Branch:** `task/t605-storyboards`

**Needs first:** [T503](T503-camera-part-3-teleprompter.md) Camera, part 3: teleprompter, [T604](T604-ideas-board.md) Ideas board

## Goal

Plan shot by shot, film each one, and get a rough cut.

## What to do

- Shots with script, notes, planned length and a reference picture. Record into a shot with its script in the teleprompter, keep several takes, and choose the best.
- "Build timeline" places the chosen takes in order, with captions if wanted, as one undo step.
- Add tools so an agent can turn a script into shots.

## Main files

new `packages/core/src/ops/storyboard.ts`, new `packages/mcp/src/tools/storyboard.ts`, new `apps/desktop/src/ui/Storyboard.tsx`

## Done when

A test goes from a three-shot board to a timeline. Changing a take updates it.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Plan three shots, film them, and build the timeline.
