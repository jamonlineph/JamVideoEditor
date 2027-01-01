# T214: Project folders, sorting and thumbnail shape

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t214-project-folders-sorting-and-thum`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

Keep many projects in order.

## Today

Search, pin, favourites, multi-select, duplicate and delete exist. The UI sorts by date and name.

## What to do

- Add folders in `packages/engine/src/library.ts`, with tools to create, rename, delete and move. Deleting a folder keeps its projects.
- Sort by date, name, favourites, length and size. Show square or 9:16 thumbnails.

## Main files

`packages/engine/src/library.ts`, `packages/mcp/src/tools/project.ts`, `apps/desktop/src/ui/Home.tsx`

## Done when

An existing library opens with nothing lost.

## How the owner checks it

Make a folder and move two projects into it.
