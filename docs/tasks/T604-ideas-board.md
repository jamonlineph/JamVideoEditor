# T604: Ideas board

**Milestone:** M6 Templates and planning · **Size:** Medium · **Branch:** `task/t604-ideas-board`

**Needs first:** [T214](T214-project-folders-sorting-and-thumbnail-shape.md) Project folders, sorting and thumbnail shape

## Goal

Collect ideas before filming.

## What to do

- Notes, links, saved sounds, pictures and short clips as cards, with tags and search. Start a project or storyboard from a card.
- Accept links and media through Android's Share. Keep a link as text only; the app does not load it.
- Add tools so a connected agent can read the board and add suggestions, marked as coming from the agent. This replaces Edits' weekly ideas and assistant.

## Main files

new `packages/engine/src/ideas.ts`, new `packages/mcp/src/tools/ideas.ts`, new `apps/desktop/src/ui/Ideas.tsx`

## Done when

Everything works offline and is stored in the workspace.

## How the owner checks it

Ask your connected AI: "add ten video ideas about my topic".
