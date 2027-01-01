# T006: Give the MCP server a fixed address and simple setup

**Milestone:** M0 Foundations · **Size:** Small · **Branch:** `task/t006-give-the-mcp-server-a-fixed-addr`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

An AI client is set up once and keeps working after restarts.

## Today

The engine uses a random port and a new token each time, unless `--port` is given.

## What to do

- Default to port 19517. If it is taken, use another and say so clearly in the MCP window. Do not use 19501; Edits uses it.
- Keep the token in the workspace with owner-only permissions, and add a "New token" button.
- In `McpConnectionDialog.tsx`, show copy-ready setup for Claude Code, Codex, Cursor and Antigravity. Keep the ADB instructions for a client outside Android.
- Mark each tool as `home` or `editor` in `getCapabilities`.

## Main files

`packages/mcp/src/http.ts`, `packages/mcp/src/cli.ts`, `apps/desktop/src/ui/McpConnectionDialog.tsx`, `apps/android/src/app/jamcut/studio/Engine.java`

## Done when

A client still connects after the app restarts. Requests without the token, or from another origin, are still refused.

## How the owner checks it

Connect your AI tool, restart JamCut, and use the tool again without changing settings.
