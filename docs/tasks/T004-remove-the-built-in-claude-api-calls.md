# T004: Remove the built-in Claude API calls

**Milestone:** M0 Foundations · **Size:** Small · **Branch:** `task/t004-remove-the-built-in-claude-api-c`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

The app never contacts a server. AI help comes only from agents connected through MCP.

## Today

`packages/engine/src/ai/` can call the Claude API for `describeClip`, better retake detection and text prompts in `trackObject`, if a key is set.

## What to do

- Remove the `@anthropic-ai/sdk` dependency, `packages/engine/src/ai/`, and the `claude` settings.
- Keep the local retake detection. `trackObject` takes a box instead of a text prompt.
- Replace `describeClip` with guidance in its tool description: an agent looks at `captureSourceFrames` and `get_transcript` itself. Remove the tool if nothing local is left.
- Add a test that scans the built engine and UI for non-loopback URLs, with a short list of allowed ones such as licence links.
- Update the comment in `AndroidManifest.xml` and the README section "Optional Claude features".

## Main files

`packages/engine/src/ai/`, `packages/engine/src/host.ts`, `packages/engine/src/workspace.ts`, `packages/mcp/src/tools/vision.ts`, `packages/engine/test/ai.test.ts`

## Done when

No API key setting exists and the URL test passes.

## How the owner checks it

Nothing visible changes. Remove silences and retakes still work.
