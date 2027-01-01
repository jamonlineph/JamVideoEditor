# T602: Templates, part 2: gallery and 20 originals

**Milestone:** M6 Templates and planning · **Size:** Large · **Branch:** `task/t602-templates-part-2-gallery-and-20`

**Needs first:** [T601](T601-templates-part-1-save-and-fill.md) Templates, part 1: save and fill, [T309](T309-starter-music.md) Starter music, [T113](T113-text-presets-mood-seasonal-and-movie-poster.md) Text presets: Mood, Seasonal and Movie Poster, [T017](T017-make-the-editor-comfortable-on-a-phone.md) Make the editor comfortable on a phone

## Goal

Choose a template, pick clips, and get a finished video.

## What to do

- Gallery with preview, length and number of slots. Pick all clips at once, swap and reorder, then open in the editor.
- Make 20 originals covering travel, food, product, before and after, quote, tips, vlog, event, sports and seasonal, using only bundled looks and music.
- "Copy the timing of a video": detect cuts and beats in a video you provide, and make empty slots. It does not copy the video.

## Main files

new `apps/desktop/src/ui/Templates.tsx`, `apps/desktop/src/ui/Home.tsx`

## Done when

A UI test goes from template to export. All 20 render without warnings.

## How the owner checks it

Make a video from a template in under two minutes.
