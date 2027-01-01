# T208: Trim before import

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t208-trim-before-import`

**Needs first:** [T017](T017-make-the-editor-comfortable-on-a-phone.md) Make the editor comfortable on a phone

## Goal

Pick just the part you need before adding a clip.

## What to do

- After choosing files, show a player per clip with start and end handles, and Add all. Skipping adds the whole clip.
- Do not cut the file. Import it and use the range on the timeline, so it can be extended later.
- Support the same range in `addMedia`, if it does not already.

## Main files

`apps/desktop/src/ui/Dock.tsx`, `apps/desktop/src/ui/Home.tsx`, `packages/mcp/src/tools/timeline.ts`

## Done when

A UI test imports the middle two seconds of a clip.

## How the owner checks it

Import a long phone video and keep only five seconds.
