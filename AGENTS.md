# Instructions for AI agents

Read this before changing anything. It applies to every AI tool: Claude Code, Codex, Cursor, Antigravity, Gemini and others.

JamCut Studio is a video editor. Its targets are **Googlebook and Android**. The owner is not expected to read code, so explain results in plain words.

## Fixed decisions

Do not reopen these or work around them.

| Decision | What it means for you |
|---|---|
| Googlebook and Android are the targets | Test at phone size and laptop size. Mac, Windows and Linux builds must keep building, but get no work of their own. No iPhone app |
| Fully offline | The app contacts no server and downloads nothing at run time. Loopback (`127.0.0.1`) is the only network use |
| No accounts, sync or publishing | Nothing posts to Instagram or any other service. Files move through Android's share sheet |
| AI only through MCP | The app calls no AI service and holds no AI keys. Connected agents use its MCP tools |
| No paid services | No GIF search, no stock libraries |
| Original work | Never extract or copy assets from Edits, Instagram, CapCut or other apps. Recreate looks from their written descriptions |

## One task at a time

1. Your task is one file in [docs/tasks](docs/tasks/README.md), with a matching GitHub issue. Read all of it. If you were given no task, ask which one.
2. Check that every task under "Needs first" is closed. If one is not, stop and say so.
3. Start from the newest `main`, on the branch named in the task.
4. Run the tests before changing anything, so you know what was already broken.
5. Do only that task. If you find another problem, write it in the pull request. Do not fix it there.
6. Open one pull request. Fill in the template and write `Closes #<issue number>`. Large tasks may use several pull requests; only the last one closes the issue.
7. Do not merge. The owner merges after checking it on a device.

**If you are stuck,** or the task does not match the code, stop and explain it in the issue or pull request. A clear question is better than a guess.

## Honest results

- Never skip, delete or weaken a test to make it pass.
- Say exactly what you ran and what happened. If you could not test on Android, write "not tested on Android".
- Do not claim a look is right without opening the picture.

## Set up and test

Needs Node.js 22 or newer and FFmpeg on the `PATH`.

```bash
npm ci
```

```bash
node node_modules/electron/install.js
```

```bash
npm run build
```

Run the parts you changed while working:

```bash
npx vitest run packages/core packages/renderer
```

Draw every look in the catalog on sheets in `release/gallery`, and see which ones differ from their approved pictures:

```bash
npm run gallery
```

If you meant to add or change a look, open its sheet, then approve just that one and commit the new picture. Never approve a picture you have not opened:

```bash
npm run gallery:approve -- circle_reveal
```

Run everything before opening the pull request (on Linux without a screen, as CI does):

```bash
xvfb-run -a npm test
```

Use the editor in a browser, which is close to what Android shows:

```bash
node packages/mcp/dist/cli.js serve --web
```

CI builds the Android app, installs it in an emulator, and makes and exports a video. The `.apk` is under **Artifacts** on the run's page, next to `look-gallery` (the sheets, and how long each look takes to draw).

## Where things are

| Folder | What it holds |
|---|---|
| `packages/core` | The project format, editing operations, catalogs, and the scene for each moment. No files, network or screen |
| `packages/engine` | Files, database, FFmpeg, sound, transcripts, vision, export |
| `packages/renderer` | Drawing with WebGL: layers, effects, transitions, text |
| `packages/render-host` | Runs the renderer for the engine |
| `packages/mcp` | The tools used by both agents and the interface, and the local server |
| `apps/desktop/src/ui` | The interface, used on every platform |
| `apps/desktop/src/web` | Replacements for desktop features in the browser and on Android |
| `apps/android` | The Android app: plain Java, no Gradle, no libraries |

## How to build a feature

1. **Operation** in `packages/core/src/ops`, with unit tests.
2. **Tool** in `packages/mcp/src/tools`, called through `mutate(...)`, with a test in `packages/mcp/test/tools.test.ts`. A test fails if a tool has none.
3. **Interface** that calls the same tool. The interface must never do something agents cannot.

Rules that apply everywhere:

- **One action is one undo step,** also for changes to many clips.
- **Saved projects never change appearance.** Do not rename, remove or alter an existing catalog id. A different look gets a new id.
- **Preview and export must match.** A frame depends only on the project and the time. Use fixed seeds, never `Math.random()` or the clock.
- **Colours** are `#RRGGBB` or `#RRGGBBAA`. **Times** are seconds. **Positions** run from 0 to 1 and mark the centre of an item.
- **Text on screen** goes through `t("…")` and needs a Spanish entry in `apps/desktop/src/ui/locales/es.ts`.
- **Android:** touch targets of at least 44 px. Check at 412×915 and 1280×800.
- **Speed:** aim for under 4 ms per effect at 1080p on a normal GPU. Phones are much slower.
- **No new dependencies** unless the task asks for one. If you need one, explain why in the pull request.

## Changing the project format

1. Only one open pull request may change the format. Check first.
2. Raise `SCHEMA_VERSION` in `packages/core/src/schema.ts` by one.
3. Add the upgrade step in `packages/core/src/migrations.ts`.
4. Make new fields optional where possible.
5. Add a test that opens a project saved in the previous version and gets the same result.

## Fonts, sounds, pictures and models

- Use only what you made, or what is under an open licence: SIL OFL, Apache 2.0, MIT, CC0 or CC BY.
- List each in `docs/ASSETS.md` with name, source, licence and author. Create the file if it is missing. If you cannot confirm the licence, leave the item out.
- This repository is public. Never commit keys, passwords, tokens or personal media.

## When you finish

- Update `README.md` if users will notice the change.
- Mark finished rows **Done** in `docs/EDITS-PARITY-CATALOG.md`.
- In the pull request, tell the owner in plain words what changed and how to try it on a phone.
