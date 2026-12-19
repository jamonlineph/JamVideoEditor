import { describe, expect, it } from "vitest";
import {
  EditContext,
  ProjectSchema,
  STARTER_TEMPLATES,
  addBeatMarker,
  addMediaAssets,
  addMediaToTimeline,
  applyStarterTemplate,
  autoPunchIn,
  beatSyncCuts,
  createProject,
  evaluateScene,
  finalize,
  mainTrack,
  sequentialIds,
  snapshotMain,
  type MediaLayer,
  type VideoElement,
} from "../src/index.js";

describe("phase 5: smart workflows, blurred BG fill, and starter templates", () => {
  function setupProject() {
    const ids = sequentialIds();
    const project = createProject({ id: ids("prj"), name: "Phase 5", ids, now: 1 });
    const run = <T,>(fn: (ctx: EditContext) => T): T => {
      const ctx = new EditContext(project, ids, 1);
      const before = snapshotMain(project);
      const res = fn(ctx);
      finalize(ctx, before);
      ProjectSchema.parse(project);
      return res;
    };
    const img = {
      id: ids("med"),
      kind: "image" as const,
      name: "clip.png",
      path: "/tmp/clip.png",
      width: 1920,
      height: 1080,
      hasVideo: true,
      hasAudio: false,
      sizeBytes: 2048,
      importedAt: 1,
    };
    run((ctx) => {
      addMediaAssets(ctx, [img]);
      addMediaToTimeline(ctx, img, { durationSeconds: 2 });
      addMediaToTimeline(ctx, img, { durationSeconds: 2 });
      addMediaToTimeline(ctx, img, { durationSeconds: 2 });
    });
    return { project, run };
  }

  it("alternates punch-in scale across consecutive main-track clips", () => {
    const { project, run } = setupProject();
    const res = run((ctx) => autoPunchIn(ctx, { baseScale: 1.0, punchScale: 1.15 }));
    expect(res.updated).toBe(3);
    const ids = mainTrack(project).elementIds;
    expect((project.elements[ids[0]] as VideoElement).transform.scale).toBe(1.0);
    expect((project.elements[ids[1]] as VideoElement).transform.scale).toBe(1.15);
    expect((project.elements[ids[2]] as VideoElement).transform.scale).toBe(1.0);
  });

  it("splits main-track clips on beat markers with beatSyncCuts", () => {
    const { project, run } = setupProject();
    run((ctx) => {
      addBeatMarker(ctx, 1.0, 0.9);
      addBeatMarker(ctx, 3.0, 0.9);
    });
    const res = run((ctx) => beatSyncCuts(ctx, { addTransitions: false }));
    expect(res.splits).toBe(2);
    expect(mainTrack(project).elementIds).toHaveLength(5);
  });

  it("injects a blurred cover background layer when canvas.backgroundBlur is enabled", () => {
    const { project, run } = setupProject();
    run((ctx) => {
      ctx.draft.canvas.backgroundBlur = true;
    });
    const scene = evaluateScene(project, 0.5, { width: 1080, height: 1920 });
    expect(scene.layers.length).toBe(2);
    const bg = scene.layers[0] as MediaLayer;
    expect(bg.elementId.endsWith("__bg")).toBe(true);
    expect(bg.effects.some((f) => f.effectId === "blur")).toBe(true);
  });

  it("applies every starter template cleanly", () => {
    expect(STARTER_TEMPLATES.length).toBe(5);
    for (const tpl of STARTER_TEMPLATES) {
      const { run } = setupProject();
      const res = run((ctx) => applyStarterTemplate(ctx, tpl.id));
      expect(res.applied.length).toBeGreaterThan(0);
    }
  });
});
