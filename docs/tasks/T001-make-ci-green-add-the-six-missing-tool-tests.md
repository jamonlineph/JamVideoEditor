# T001: Make CI green: add the six missing tool tests

**Milestone:** M0 Foundations · **Size:** Small · **Branch:** `task/t001-make-ci-green-add-the-six-missin`

**Needs first:** Nothing. This can start now.

## Goal

The `test` job passes, so a red CI run means the change under review is broken.

## Today

One test fails: "covers every registered tool" in `packages/mcp/test/tools.test.ts`. Six tools are never called by a test: `duplicateProject`, `removeMedia`, `purgeUnusedMedia`, `relinkMedia`, `renameElement`, `editCompoundClip`.

## What to do

- Add real tests that call each tool and check its effect, including that `undo` restores the project where the tool is undoable.
- Do not shorten the list or exempt tools from the check.
- Fix outdated README lines: the tool count (196), the number of inspector panels (43), and the line saying HDR is not tone-mapped.

## Main files

`packages/mcp/test/tools.test.ts`, `README.md`

## Done when

All tests pass and the CI `test` job is green.

## How the owner checks it

Open the pull request and confirm every check has a green tick.
