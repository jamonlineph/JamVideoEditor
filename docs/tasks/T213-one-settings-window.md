# T213: One settings window

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t213-one-settings-window`

**Needs first:** [T006](T006-give-the-mcp-server-a-fixed-address-and-simple-setup.md) Give the MCP server a fixed address and simple setup, [T212](T212-change-any-keyboard-shortcut.md) Change any keyboard shortcut

## Goal

General, Automation (MCP), Keyboard shortcuts, Storage, Help and About in one place.

## Today

Settings are spread over Home and several windows.

## What to do

- Move them without changing what they do. About lists the version and the licences from `docs/ASSETS.md`.
- There is no Account section, because the app has no account.

## Main files

`apps/desktop/src/ui/Home.tsx`, new `apps/desktop/src/ui/SettingsDialog.tsx`, `apps/desktop/src/ui/McpConnectionDialog.tsx`

## Done when

Every old setting is reachable from Home and the editor.

## How the owner checks it

Open Settings from both places.
