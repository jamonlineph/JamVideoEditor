# Plan: bring JamCut up to Edits, offline, on Googlebook and Android

Updated 1 January 2027 with the owner's decisions. The work is split into 92 tasks that any AI tool can do one at a time.

- **Progress:** [GitHub issues](https://github.com/jamonlineph/JamVideoEditor/issues) and [milestones](https://github.com/jamonlineph/JamVideoEditor/milestones)
- **Task briefs:** [docs/tasks](tasks/README.md)
- **Every named look, with its status:** [EDITS-PARITY-CATALOG.md](EDITS-PARITY-CATALOG.md)
- **Rules for AI tools:** [AGENTS.md](../AGENTS.md)

## Decisions

| Question | Decision |
|---|---|
| Platforms | Googlebook and Android. No iPhone or iPad app. The existing Mac, Windows and Linux builds stay, without work of their own |
| Publishing and analytics | Not included |
| AI services | Not included. AI help comes from agents connected to the existing MCP server |
| GIFs and stickers | No paid service. Basic original stickers, plus GIF files you import |
| Online features | None. No server, account or automatic sync. Speech and vision models ship inside the app |

## How to work with an AI, step by step

1. Open the [milestones](https://github.com/jamonlineph/JamVideoEditor/milestones) page and choose the first one that is not finished.
2. Open its lowest-numbered open issue. Check that the issues under "Needs first" are closed.
3. Copy the **prompt** at the top of the issue into your AI tool.
4. The AI works on its own branch and opens a pull request.
5. Wait for the checks. A red cross means it is not ready: give the AI the link to the failed check.
6. Open the check's **Artifacts** and download `JamCut-Studio-Android`. Install it, and follow "How the owner checks it" in the issue.
7. If it works, merge. The issue closes itself and the milestone moves forward. If not, describe the problem in the pull request and give it back to the AI.

Use one AI on one task at a time until milestone M0 is finished. After that you can run two at once, if they do not share an `area:` label and only one has the `schema` label.

**To publish a version,** once a milestone is finished: GitHub → Releases → Draft a new release → create a tag such as `v0.2.0` on `main`. GitHub then builds the apps and attaches them.

## Milestones

| | Milestone | Tasks | Result |
|---|---|---:|---|
| M0 | Foundations | 17 | Green checks, updates that keep your projects, fully offline, and comfortable on a phone |
| M1 | Creative library | 22 | The named transitions, filters, captions, text styles and effects |
| M2 | Editing and projects | 16 | Blade and trim tools, groups, speed curves, shortcuts, folders, versions |
| M3 | Colour, sound and captions | 12 | Automatic colour, retouch, sound library, voice effects, captions in two languages |
| M4 | Doodles, stickers and carousels | 9 | Drawing, about 180 original stickers, multi-slide posts |
| M5 | Camera | 5 | Filming with teleprompter, filters and green screen |
| M6 | Templates and planning | 7 | Templates, brand kits, ideas, storyboards, effects made by your AI |
| M7 | HDR and final check | 4 | HDR export, and a comparison with the full Edits list |

**Start with T001 and T002.** T001 makes the checks on GitHub reliable. T002 needs you: without a permanent key, every new test version deletes the projects on your phone.

## Where JamCut stands today

| Area | Already there | Main gaps | Milestone |
|---|---|---|---|
| Creative library | 33 of 273 named items, 33 close | 207 new items | M1 |
| Timeline and editing | Most | Cursor modes, roll trim, groups, custom speed curves, smooth slow motion | M2 |
| Projects and workspace | Half | Folders, versions, layouts, custom shortcuts | M2 |
| Colour and masks | Most | Real automatic colour, compare, saved looks, retouch | M3 |
| Audio | Most | Voice effects, built-in sounds and music, master volume | M3 |
| Captions and speech | Most | Second language, censoring, dictionary, better voices | M3 |
| Doodles, stickers, carousels | 20 stickers | Nearly everything | M4 |
| Camera | None | Everything | M5 |
| Templates and planning | Teleprompter | Everything else | M6 |
| Export | 720p, 1080p, 4K, no watermark | 2K, HDR | M2, M7 |
| Agent control (MCP) | 199 tools at a fixed address, with setup for four AI tools | Tools for each new feature | Every milestone |

JamCut already does things that are not in the Edits list: multicam, compound clips, green screen on recorded clips, stabilization, and GIF, WebM and audio export.

## Left out, and what replaces it

| Edits feature | Why | Instead |
|---|---|---|
| iPhone, iPad and Mac versions | Decision | Googlebook and Android |
| Publishing to Instagram and Facebook, Trial Reels, tags, location, clickable links | Decision | Export, then share through Android |
| Insights, reports, Popular Topics, copyright check | Needs Instagram | – |
| Trending feed, saved Reels and saved Instagram audio | Needs Instagram | Ideas board with your own links and files (T604) |
| Instagram music library | Licensed and online | Starter music and your own files (T309) |
| Muse video and image generation, Restyle, Animate, Remove people | Decision | A connected agent can import clips made elsewhere |
| Edits Assistant, weekly ideas | Decision | A connected agent writes to the Ideas board (T604) |
| Effect Builder | Publishes to Instagram | A connected agent builds effects for your videos (T607) |
| 1,600 stickers and online GIFs | Decision | About 180 original stickers and imported GIFs (T404, T405) |
| 600 fonts | Too large to bundle offline | About 100, plus your own font files (T107) |
| Automatic style sync | Decision | Brand kit files (T603) |
| Dolby Vision | Needs Apple devices | HDR as HLG (T703) |
| KING preset, Filipe font | Belong to others | Original designs |

## Things to know

- **App size.** The Android file is about 174 MB today. Bundled models add about 150 MB. With fonts, sounds and music, expect roughly 400 to 450 MB. That is the price of working fully offline.
- **One existing feature is removed.** T004 takes out the optional Claude API calls, to match the offline decision. They are off unless someone adds a key.
- **Bilingual captions need a translation from somewhere.** You type it, import it, or ask your connected agent. There is no translator inside the app.
- **Camera quality depends on the phone.** The app offers only what the device supports.
- **Live green screen is uncertain.** T505 starts with a speed test on your phone before anything else is built.

## Risks

| Risk | Response |
|---|---|
| Different AI tools work in different ways | `AGENTS.md`, one task per pull request, and the same checks for all |
| An AI says it is finished when it is not | Automatic tests, pictures, and your own check on the phone before merging |
| Two tasks change the same files | One task at a time in M0; `area:` and `schema` labels after that |
| Old projects break | Old looks are frozen by tests, and every format change has an upgrade step |
| Slow playback on phones | A time budget for each effect, and lower preview quality when needed |
| Too many similar looks | Named items first. You approve original designs before they are built |

## What this is based on

- The code, read on 1 January 2027. In CI that day, 355 tests passed, 4 were skipped and 1 failed (T001). The Android app was built and passed its emulator test.
- The Edits feature list as the owner supplied it. It was not compared with the Edits app; T704 does that.
