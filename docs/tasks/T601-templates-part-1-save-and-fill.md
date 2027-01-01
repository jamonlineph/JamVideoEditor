# T601: Templates, part 1: save and fill

**Milestone:** M6 Templates and planning · **Size:** Large · **Branch:** `task/t601-templates-part-1-save-and-fill`

**Needs first:** [T203](T203-group-clips.md) Group clips

## Goal

Turn any project into a template with slots you can refill.

## What to do

- Mark clips as slots or locked. Keep timing, effects, text, transitions and music.
- Filling a slot keeps its length, chooses the best part of a longer clip, and slows, loops or warns when a clip is too short.
- Save as one `.jamtemplate` file that holds everything needed offline, without the personal clips in the slots. Check imported files carefully: sizes, paths and file types.
- Add tools to save, list, describe and fill templates.

## Main files

new `packages/core/src/ops/template.ts`, new `packages/engine/src/templates.ts`, new `packages/mcp/src/tools/templates.ts`

## Done when

A test saves, moves to an empty workspace, fills and renders a template. A damaged or unsafe file is refused.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Nothing in the interface yet.
