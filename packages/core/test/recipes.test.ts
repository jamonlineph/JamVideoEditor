import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addMediaToTimeline, applyEffect, effectEase, evaluateEnvelope, evaluateScene, migrateProject, resolveEffects, setSpeed, trimElement,
  type ClipClock, type EffectInstance, type EffectRecipe, type EffectTiming, type Envelope, type MediaLayer, type Scene,
} from "../src/index.js";
import { makeSession } from "./fixtures.js";

const SIZE = { width: 360, height: 640 };
const clock = (localSeconds: number, durationSeconds = 4, beats?: number[]): ClipClock => ({ localSeconds, durationSeconds, ...(beats && { beats }) });
const env = (mode: Envelope["mode"], extra: Partial<Envelope> = {}): Envelope => ({ target: "scale", mode, from: 0, to: 10, seconds: 1, easing: "linear", ...extra });

describe("effect envelopes", () => {
  const values = (e: Envelope, times: number[], duration = 4, beats?: number[]) => times.map((t) => +evaluateEnvelope(e, clock(t, duration, beats)).toFixed(4));

  it("acts at the start, at the end and across the clip", () => {
    expect(values(env("in"), [-1, 0, 0.5, 1, 3])).toEqual([0, 0, 5, 10, 10]);
    expect(values(env("out"), [0, 3, 3.5, 4, 5])).toEqual([0, 0, 5, 10, 10]);
    expect(values(env("through"), [0, 1, 2, 4])).toEqual([0, 2.5, 5, 10]);
  });

  it("goes there and back in a loop", () => {
    expect(values(env("loop"), [0, 0.25, 0.5, 0.75, 1, 1.5])).toEqual([0, 5, 10, 5, 0, 10]);
  });

  it("jumps on a beat and settles, and rests without beats", () => {
    expect(values(env("beat"), [0.5, 1, 1.5, 2.5, 3, 3.5], 4, [1, 3])).toEqual([0, 10, 5, 0, 10, 5]);
    expect(values(env("beat"), [0, 1, 2])).toEqual([0, 0, 0]);
  });

  it("fits in a clip shorter than the effect", () => {
    expect(values(env("in"), [0, 0.25, 0.5], 0.5)).toEqual([0, 5, 10]);
    expect(values(env("out"), [0, 0.25, 0.5], 0.5)).toEqual([0, 5, 10]);
    // In and out share the clip in proportion to their lengths.
    const recipe: EffectRecipe = { passes: [{ envelopes: [env("in", { target: "x", from: 1, to: 0, seconds: 3 }), env("out", { target: "y", from: 0, to: 1, seconds: 1 })] }] };
    const at = (t: number) => resolveEffects([{ instanceId: "fx", effectId: "r", intensity: 100, params: {} }], clock(t, 2), () => recipe).motion;
    expect(at(0)).toMatchObject({ x: 1, y: 0 });
    expect(at(1.5)).toMatchObject({ x: 0, y: 0 });
    expect(at(1.75).y).toBeCloseTo(0.5);
    expect(at(2)).toMatchObject({ x: 0, y: 1 });
  });

  it("starts and ends every easing exactly, and lets spring and overshoot go past", () => {
    for (const easing of ["linear", "easeIn", "easeOut", "easeInOut", "spring", "overshoot"] as const) {
      expect([effectEase(easing, 0), effectEase(easing, 1)]).toEqual([0, 1]);
      // No jump at either end.
      expect(effectEase(easing, 0.001), easing).toBeLessThan(0.05);
      expect(Math.abs(effectEase(easing, 0.999) - 1), easing).toBeLessThan(0.05);
    }
    const peak = (easing: "spring" | "overshoot") => Math.max(...Array.from({ length: 101 }, (_, i) => effectEase(easing, i / 100)));
    expect(peak("spring")).toBeGreaterThan(1.05);
    expect(peak("overshoot")).toBeGreaterThan(1.05);
  });
});

describe("resolved effects", () => {
  const fx = (extra: Partial<EffectInstance> = {}): EffectInstance => ({ instanceId: "fx", effectId: "vignette", intensity: 80, params: { softness: 20 }, ...extra });
  const strength = (timing: EffectTiming, t: number) => resolveEffects([fx({ timing })], clock(t)).effects[0]?.intensity;

  it("leaves an effect without timing as it is", () => {
    expect(resolveEffects([fx()], clock(1))).toEqual({ effects: [fx()], motion: { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 } });
  });

  it("fades a plain effect's strength, and drops it while it does nothing", () => {
    expect([0, 0.5, 1, 3].map((t) => strength({ mode: "in", seconds: 1, easing: "linear" }, t))).toEqual([80, 40, undefined, undefined]);
    expect([0, 3, 3.5, 4].map((t) => strength({ mode: "out", seconds: 1, easing: "linear" }, t))).toEqual([undefined, undefined, 40, 80]);
    expect([0, 2, 4].map((t) => strength({ mode: "through" }, t))).toEqual([undefined, 40, 80]);
    expect([0, 1, 2].map((t) => strength({ mode: "loop", seconds: 2 }, t))).toEqual([undefined, 80, undefined]);
    // A spring that swings past full stays within 0..100.
    for (let t = 3; t <= 4; t += 0.02) expect(resolveEffects([fx({ intensity: 100, timing: { mode: "out", seconds: 1, easing: "spring" } })], clock(t)).effects[0]?.intensity ?? 0).toBeLessThanOrEqual(100);
  });

  it("runs a recipe's passes and moves the clip, scaled by the intensity", () => {
    const recipe: EffectRecipe = {
      passes: [
        { effect: "pixelate", params: { size: 5 }, envelopes: [env("in", { target: "param.size", from: 50, to: 10 })] },
        { envelopes: [env("in", { target: "scale", from: 2, to: 1 }), env("in", { target: "rotation", from: 90, to: 0 }), env("in", { target: "opacity", from: 0, to: 1 }), env("in", { target: "blur", from: 40, to: 0 })] },
      ],
    };
    const at = (t: number, extra: Partial<EffectInstance> = {}) => resolveEffects([fx({ intensity: 50, params: {}, ...extra })], clock(t), () => recipe);
    expect(at(0)).toEqual({
      effects: [
        { instanceId: "fx", effectId: "pixelate", intensity: 50, params: { size: 50 } },
        { instanceId: "fx", effectId: "blur", intensity: 50, params: { radius: 40 } },
      ],
      motion: { scale: 1.5, x: 0, y: 0, rotation: 45, opacity: 0.5 },
    });
    expect(at(2)).toEqual({ effects: [{ instanceId: "fx", effectId: "pixelate", intensity: 50, params: { size: 10 } }], motion: { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 } });
    // A chosen timing replaces the recipe's own.
    expect(at(1, { timing: { mode: "in", seconds: 2, easing: "linear" } }).motion.scale).toBeCloseTo(1.25);
  });
});

describe("timed effects in a scene", () => {
  const LINEAR = { easing: "linear", seconds: 1 } as const;
  function clip(mode: EffectTiming["mode"], change?: (s: ReturnType<typeof makeSession>, id: string) => void) {
    const s = makeSession();
    const id = s.transact("add", "t", (c) => {
      const el = addMediaToTimeline(c, c.draft.media.med_a, {});
      applyEffect(c, c.draft.elements[el.id], { effectId: "vignette", timing: { mode, ...LINEAR } });
      return el.id;
    }).result;
    change?.(s, id);
    const el = s.state.elements[id];
    return { el, at: (local: number) => (evaluateScene(s.state, el.start + local, SIZE).layers[0] as MediaLayer).effects[0]?.intensity ?? 0 };
  }

  it("counts from the new edges of a trimmed clip", () => {
    const { el, at } = clip("in", (s, id) => s.transact("trim", "t", (c) => void trimElement(c, c.draft.elements[id], "left", 3)));
    expect(el.duration).toBeCloseTo(7);
    expect([at(0), at(0.5), at(1.5)].map((v) => +v.toFixed(3))).toEqual([100, 50, 0]);
    const end = clip("out", (s, id) => s.transact("trim", "t", (c) => void trimElement(c, c.draft.elements[id], "right", 4)));
    expect(end.el.duration).toBeCloseTo(6);
    expect([end.at(4.9), end.at(5.5)].map((v) => +v.toFixed(3))).toEqual([0, 50]);
  });

  it("keeps its length on a sped-up clip", () => {
    const { el, at } = clip("out", (s, id) => s.transact("speed", "t", (c) => void setSpeed(c, c.draft.elements[id], 2)));
    expect(el.duration).toBeCloseTo(5);
    expect([at(3.9), at(4.5)].map((v) => +v.toFixed(3))).toEqual([0, 50]);
  });
});

it("draws a project saved before effects had timing exactly as before", () => {
  const saved = JSON.parse(fs.readFileSync(new URL("./fixtures-data/project-v3.json", import.meta.url), "utf8")) as { project: unknown; size: typeof SIZE; scenes: Scene[] };
  expect((saved.project as { schemaVersion: number }).schemaVersion).toBe(3);
  const project = migrateProject(saved.project);
  for (const scene of saved.scenes) expect(JSON.parse(JSON.stringify(evaluateScene(project, scene.timeSeconds, saved.size)))).toEqual(scene);
});
