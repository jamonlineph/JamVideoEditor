# T215: Project versions

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t215-project-versions`

**Needs first:** [T214](T214-project-folders-sorting-and-thumbnail-shape.md) Project folders, sorting and thumbnail shape

## Goal

Keep alternative edits of one project, such as short and long.

## Today

Snapshots restore an earlier state but cannot be edited side by side.

## What to do

- A version is its own editable project, linked to a parent. Show versions as one stack on Home, with a switcher in the editor.
- Media files are shared, not copied. Deleting the parent keeps its versions.

## Main files

`packages/engine/src/library.ts`, `packages/engine/src/host.ts`, `packages/mcp/src/tools/project.ts`, `apps/desktop/src/ui/Home.tsx`

## Done when

Editing one version never changes another.

## How the owner checks it

Create a version, cut it shorter, and switch back.
