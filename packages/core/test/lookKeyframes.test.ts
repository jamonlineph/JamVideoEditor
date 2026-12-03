import { describe, expect, it } from "vitest";
import {
  ProjectSchema,
  addMediaToTimeline,
  applyEffect,
  evaluateScene,
  isKeyframeProperty,
  keyframeableProperties,
  removeKeyframe,
  setColorGrade,
  setKeyframe,
  splitElement,
  type MediaLayer,
  type VideoElement,
} from "../src/index.js";
import { makeSession } from "./fixtures.js";

const SIZE = { width: 1920, height: 1080 };

function clip() {
  const s = makeSession();
  const id = s.transact("add", "t", (c) => (addMediaToTimeline(c, c.draft.media.med_b, {}) as VideoElement).id).result;
  return { s, id };
}

function layerAt(s: ReturnType<typeof makeSession>, id: string, t: number): MediaLayer {
  return evaluateScene(s.state, t, SIZE).layers.find((l) => l.elementId === id) as MediaLayer;
}

describe("keyframed color and effect settings", () => {
  it("knows which property names are valid", () => {
    expect(isKeyframeProperty("grade.exposure")).toBe(true);
    expect(isKeyframeProperty("grade.fade")).toBe(true);
    expect(isKeyframeProperty("grade.sparkle")).toBe(false);
    expect(isKeyframeProperty("effect.fx_1.intensity")).toBe(true);
    expect(isKeyframeProperty("effect.fx_1")).toBe(false);
    expect(isKeyframeProperty("effect..intensity")).toBe(false);
    expect(isKeyframeProperty("scale")).toBe(true);
    expect(isKeyframeProperty("skew")).toBe(false);
    const { s, id } = clip();
    const bad = structuredClone(s.state);
    (bad.elements[id].keyframes as Record<string, unknown>)["grade.sparkle"] = [{ offsetSeconds: 0, value: 1, easing: { type: "linear" } }];
    expect(ProjectSchema.safeParse(bad).success).toBe(false);
  });

  it("animates a grade slider through the scene and keeps the static value elsewhere", () => {
    const { s, id } = clip();
    s.transact("grade", "t", (c) => setColorGrade(c, c.draft.elements[id], { contrast: 20 }));
    s.transact("kf", "t", (c) => {
      const el = c.draft.elements[id];
      setKeyframe(c, el, { property: "grade.exposure", offsetSeconds: 0, value: -60 });
      setKeyframe(c, el, { property: "grade.exposure", offsetSeconds: 2, value: 40 });
    });
    expect(layerAt(s, id, 0).color!.grade.exposure).toBeCloseTo(-60);
    expect(layerAt(s, id, 1).color!.grade.exposure).toBeCloseTo(-10);
    expect(layerAt(s, id, 3).color!.grade.exposure).toBeCloseTo(40);
    expect(layerAt(s, id, 1).color!.grade.contrast).toBe(20);
    // The stored settings are untouched; only the evaluated scene moves.
    expect((s.state.elements[id] as VideoElement).color.grade.exposure).toBe(0);
    expect(ProjectSchema.safeParse(s.state).success).toBe(true);
  });

  it("clamps animated values to the slider range", () => {
    const { s, id } = clip();
    s.transact("kf", "t", (c) => {
      const el = c.draft.elements[id];
      setKeyframe(c, el, { property: "grade.fade", offsetSeconds: 0, value: -50 });
      setKeyframe(c, el, { property: "grade.saturation", offsetSeconds: 0, value: 400 });
    });
    expect(layerAt(s, id, 0.5).color!.grade.fade).toBe(0);
    expect(layerAt(s, id, 0.5).color!.grade.saturation).toBe(100);
  });

  it("animates an effect's intensity and numeric parameters", () => {
    const { s, id } = clip();
    const fx = s.transact("fx", "t", (c) => applyEffect(c, c.draft.elements[id], { effectId: "vignette", intensity: 50, params: { softness: 0.2, mode: "round" } })!).result;
    const props = keyframeableProperties(s.state.elements[id]);
    expect(props).toContain(`effect.${fx.instanceId}.intensity`);
    expect(props).toContain(`effect.${fx.instanceId}.softness`);
    expect(props).not.toContain(`effect.${fx.instanceId}.mode`);
    s.transact("kf", "t", (c) => {
      const el = c.draft.elements[id];
      setKeyframe(c, el, { property: `effect.${fx.instanceId}.intensity`, offsetSeconds: 0, value: 0 });
      setKeyframe(c, el, { property: `effect.${fx.instanceId}.intensity`, offsetSeconds: 4, value: 100 });
      setKeyframe(c, el, { property: `effect.${fx.instanceId}.softness`, offsetSeconds: 0, value: 0 });
      setKeyframe(c, el, { property: `effect.${fx.instanceId}.softness`, offsetSeconds: 4, value: 1 });
    });
    const mid = layerAt(s, id, 2).effects.find((e) => e.instanceId === fx.instanceId)!;
    expect(mid.intensity).toBeCloseTo(50);
    expect(mid.params.softness).toBeCloseTo(0.5);
    expect(mid.params.mode).toBe("round");
  });

  it("animates an effect parameter that still has its catalog default", () => {
    const { s, id } = clip();
    const fx = s.transact("fx", "t", (c) => applyEffect(c, c.draft.elements[id], { effectId: "vignette" })!).result;
    expect(keyframeableProperties(s.state.elements[id])).toContain(`effect.${fx.instanceId}.amount`);
    s.transact("kf", "t", (c) => setKeyframe(c, c.draft.elements[id], { property: `effect.${fx.instanceId}.amount`, offsetSeconds: 2, value: 90 }));
    // A single keyframe holds its value across the clip.
    expect(layerAt(s, id, 1).effects[0].params.amount).toBeCloseTo(90);
    s.transact("kf", "t", (c) => setKeyframe(c, c.draft.elements[id], { property: `effect.${fx.instanceId}.amount`, offsetSeconds: 0, value: 10 }));
    expect(layerAt(s, id, 1).effects[0].params.amount).toBeCloseTo(50);
  });

  it("refuses effect keyframes for an effect the clip does not have", () => {
    const { s, id } = clip();
    expect(() => s.transact("kf", "t", (c) => setKeyframe(c, c.draft.elements[id], { property: "effect.fx_missing.intensity", offsetSeconds: 0, value: 10 }))).toThrow(/No effect instance/);
  });

  it("drops an effect's keyframes when the effect is removed", () => {
    const { s, id } = clip();
    const fx = s.transact("fx", "t", (c) => applyEffect(c, c.draft.elements[id], { effectId: "blur", intensity: 40 })!).result;
    s.transact("kf", "t", (c) => setKeyframe(c, c.draft.elements[id], { property: `effect.${fx.instanceId}.intensity`, offsetSeconds: 1, value: 90 }));
    s.transact("rm", "t", (c) => applyEffect(c, c.draft.elements[id], { effectId: "blur", instanceId: fx.instanceId, remove: true }));
    expect(Object.keys(s.state.elements[id].keyframes)).toEqual([]);
  });

  it("warns when a keyframed slider gets a static value, and removing all keyframes keeps the start value", () => {
    const { s, id } = clip();
    s.transact("kf", "t", (c) => {
      const el = c.draft.elements[id];
      setKeyframe(c, el, { property: "grade.temperature", offsetSeconds: 0, value: 30 });
      setKeyframe(c, el, { property: "grade.temperature", offsetSeconds: 2, value: -30 });
    });
    const res = s.transact("grade", "t", (c) => setColorGrade(c, c.draft.elements[id], { temperature: 5 }));
    expect(res.warnings.join(" ")).toMatch(/grade.temperature .* keyframed/);
    s.transact("rm", "t", (c) => removeKeyframe(c, c.draft.elements[id], "grade.temperature", { all: true }));
    expect((s.state.elements[id] as VideoElement).color.grade.temperature).toBe(30);
  });

  it("splits color keyframes with the clip", () => {
    const { s, id } = clip();
    s.transact("kf", "t", (c) => {
      const el = c.draft.elements[id];
      setKeyframe(c, el, { property: "grade.exposure", offsetSeconds: 0, value: 0 });
      setKeyframe(c, el, { property: "grade.exposure", offsetSeconds: 4, value: 80 });
    });
    const right = s.transact("split", "t", (c) => splitElement(c, c.draft.elements[id], 2)!.id).result;
    expect(layerAt(s, id, 1).color!.grade.exposure).toBeCloseTo(20);
    expect(layerAt(s, right, 3).color!.grade.exposure).toBeCloseTo(60);
  });
});
