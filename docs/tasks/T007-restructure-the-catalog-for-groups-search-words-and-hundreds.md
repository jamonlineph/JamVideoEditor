# T007: Restructure the catalog for groups, search words and hundreds of items

**Milestone:** M0 Foundations · **Size:** Small · **Branch:** `task/t007-restructure-the-catalog-for-grou`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

Adding a look means adding one entry of data.

## Today

`packages/core/src/catalog/visual.ts` holds filters, effects, transitions, stickers and more as short tuples with one category each.

## What to do

- Add optional `group`, `tags`, `aliases` and `needs` (for example `subjectMask`) to `CatalogItem`.
- Split the file into one file per catalog under `packages/core/src/catalog/`. Keep `catalog/index.ts` exports the same.
- Search must match aliases and tags. Use aliases to give existing items their Edits names where the checklist says **Have**.
- Add a test with a saved list of today's ids and data, which fails if an existing item is renamed, removed or changed.

## Main files

`packages/core/src/catalog/`, `packages/mcp/src/tools/discovery.ts`

## Done when

Every existing id still works, and searching "Circle out" finds `circle_reveal`.

## How the owner checks it

Nothing visible changes.
