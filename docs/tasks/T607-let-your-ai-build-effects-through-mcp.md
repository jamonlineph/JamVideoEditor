# T607: Let your AI build effects through MCP

**Milestone:** M6 Templates and planning · **Size:** Medium · **Branch:** `task/t607-let-your-ai-build-effects-throug`

**Needs first:** [T010](T010-effect-recipes-part-2-drawing-them.md) Effect recipes, part 2: drawing them, [T015](T015-one-library-panel-for-every-kind-of-look.md) One library panel for every kind of look

## Goal

Ask a connected agent for an effect, and use it like a built-in one. This replaces Edits' Effect Builder.

## What to do

- Add `createEffect`, `updateEffect`, `previewEffect` and `deleteEffect`, which take a recipe (T009) made of existing passes. No custom shader code: recipes can be shared, and code from others is a risk.
- Check every value and limit the number of passes. Return clear errors, so an agent can correct itself.
- Save under My effects, include them in kits, and keep a copy inside each project that uses one.

## Main files

new `packages/mcp/src/tools/effectBuilder.ts`, `packages/core/src/render/recipes.ts`

## Done when

A test creates, previews, applies and exports an effect. Bad recipes are refused with a useful message.

## How the owner checks it

Ask your connected AI: "make a dreamy slow zoom with a pink glow".
