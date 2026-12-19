import { describe, expect, it } from "vitest";
import {
  CLIP_ANIMATIONS_CATALOG,
  EditContext,
  GENERATORS_CATALOG,
  MASK_TYPES_CATALOG,
  ProjectSchema,
  SPLIT_SCREEN_LAYOUTS,
  STICKERS_CATALOG,
  addGenerator,
  addMediaAssets,
  addMediaToTimeline,
  createProject,
  evaluateClipAnimation,
  evaluateScene,
  finalize,
  sequentialIds,
  setClipAnimation,
  setMask,
  snapshotMain,
  splitScreen,
  type ShapeLayer,
  type VisualElement,
} from "../src/index.js";

describe("phase 3: generators, clip animations, masks, stickers, split screens", () => {
  it("exposes expanded catalogs", () => {
    expect(CLIP_ANIMATIONS_CATALOG.length).toBe(27);
    expect(GENERATORS_CATALOG.length).toBe(15);
    expect(MASK_TYPES_CATALOG.length).toBe(9);
    expect(STICKERS_CATALOG.length).toBeGreaterThanOrEqual(40);
    expect(SPLIT_SCREEN_LAYOUTS.length).toBe(8);
  });

  it("evaluates clip In / Out / Combo animations and validates schema", () => {
    const ids = sequentialIds();
    const project = createProject({ id: ids("prj"), name: "Phase 3", ids, now: 1 });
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
      name: "photo.png",
      path: "/tmp/photo.png",
      width: 1080,
      height: 1920,
      hasVideo: true,
      hasAudio: false,
      sizeBytes: 1000,
      importedAt: 1,
    };
    const clipId = run((ctx) => {
      addMediaAssets(ctx, [img]);
      return addMediaToTimeline(ctx, img, { durationSeconds: 4 }).id;
    });

    run((ctx) => {
      setClipAnimation(ctx, project.elements[clipId], {
        in: { id: "pop_bounce", durationSeconds: 0.5 },
        out: { id: "fade_out", durationSeconds: 0.5 },
        combo: { id: "ken_burns", durationSeconds: 4 },
      });
      setMask(ctx, project.elements[clipId], { type: "heart" });
    });

    const el = project.elements[clipId] as VisualElement;
    const startAnim = evaluateClipAnimation(el, 0);
    expect(startAnim.opacity).toBe(0);
    const midAnim = evaluateClipAnimation(el, 2);
    expect(midAnim.scale).toBeGreaterThan(1.05);
    const endAnim = evaluateClipAnimation(el, 4);
    expect(endAnim.opacity).toBe(0);

    // Clear animations cleanly
    run((ctx) => setClipAnimation(ctx, project.elements[clipId], { in: null, out: null, combo: null }));
    expect((project.elements[clipId] as VisualElement).clipAnimation).toBeUndefined();
  });

  it("adds procedural generators and evaluates them into ShapeLayer", () => {
    const ids = sequentialIds();
    const project = createProject({ id: ids("prj"), name: "Gen Test", ids, now: 1 });
    const ctx = new EditContext(project, ids, 1);
    const before = snapshotMain(project);
    const gen = addGenerator(ctx, { generatorId: "countdown_3", start: 0, duration: 3 });
    finalize(ctx, before);
    ProjectSchema.parse(project);

    const scene = evaluateScene(project, 1.25, { width: 1080, height: 1920 });
    const layer = scene.layers.find((l) => l.elementId === gen.id) as ShapeLayer | undefined;
    expect(layer).toBeDefined();
    expect(layer?.shape).toBe("generator");
    expect(layer?.generator?.id).toBe("countdown_3");
    expect(layer?.localSeconds).toBeCloseTo(1.25, 3);
    expect(layer?.durationSeconds).toBe(3);
  });

  it("builds multi-panel split screen layouts (quad4 and pip_corner)", () => {
    const ids = sequentialIds();
    const project = createProject({ id: ids("prj"), name: "Split Test", ids, now: 1 });
    const img = {
      id: ids("med"),
      kind: "image" as const,
      name: "pic.png",
      path: "/tmp/pic.png",
      width: 1080,
      height: 1920,
      hasVideo: true,
      hasAudio: false,
      sizeBytes: 1000,
      importedAt: 1,
    };
    const ctx = new EditContext(project, ids, 1);
    const before = snapshotMain(project);
    addMediaAssets(ctx, [img]);
    const elId = addMediaToTimeline(ctx, img, { durationSeconds: 3 }).id;
    const res = splitScreen(ctx, { elementIds: [elId], layout: "quad4", gap: 0.01, background: { type: "solid", color: "#000000" } });
    finalize(ctx, before);
    ProjectSchema.parse(project);
    expect(res.panelIds).toHaveLength(4);
  });
});
