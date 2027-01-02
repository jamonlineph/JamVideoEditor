import { describe, expect, it } from "vitest";
import { EFFECTS_CATALOG, evaluateScene, EFFECT_RECIPES, SAFE_FLASH_RATE, addMediaToTimeline, applyEffect, flashRate, resolveEffects, type EffectInstance, type ResolvedEffect } from "../src/index.js";
import { makeSession } from "./fixtures.js";

const fx = (effectId: string, params: EffectInstance["params"] = {}, intensity = 100): EffectInstance => ({ instanceId: effectId, effectId, intensity, params });
const at = (effects: EffectInstance[], localSeconds: number, durationSeconds = 4) => resolveEffects(effects, { localSeconds, durationSeconds });
const ids = (category: string) => EFFECTS_CATALOG.filter((e) => e.category === category && EFFECT_RECIPES[e.id]).map((e) => e.id);
const lengthOf = (id: string) => EFFECTS_CATALOG.find((e) => e.id === id)!.data.params!.find((p) => p.name === "length")?.default as number;
const plain = { effects: [], motion: { scale: 1, x: 0, y: 0, rotation: 0, opacity: 1 } };

describe("entrances and exits", () => {
  it("leave the clip alone once they are over", () => {
    for (const id of ids("entrance")) expect(at([fx(id)], 3.5), id).toEqual(plain);
    for (const id of ids("exit")) expect(at([fx(id)], 0.5), id).toEqual(plain);
  });

  it("change the clip at its very start or end, and take the length that was set", () => {
    for (const id of ids("entrance")) {
      expect(lengthOf(id), id).toBeGreaterThan(0);
      expect(at([fx(id)], 0), id).not.toEqual(plain);
      expect(at([fx(id, { length: 2 })], 0.5), id).not.toEqual(plain);
      expect(at([fx(id, { length: 0.2 })], 1), id).toEqual(plain);
    }
    for (const id of ids("exit")) {
      expect(lengthOf(id), id).toBeGreaterThan(0);
      expect(at([fx(id)], 3.99), id).not.toEqual(plain);
      expect(at([fx(id, { length: 2 })], 3.4), id).not.toEqual(plain);
      expect(at([fx(id, { length: 0.2 })], 3), id).toEqual(plain);
    }
  });

  it("share a clip that is shorter than both", () => {
    const both = [fx("blur_in", { length: 1 }), fx("blur_out", { length: 1 })];
    expect(at(both, 0.25, 0.5)).toEqual(plain);
    for (const [t, id] of [[0.05, "blur_in"], [0.45, "blur_out"]] as const) expect(new Set(at(both, t, 0.5).effects.map((e) => e.instanceId)), id).toEqual(new Set([id]));
  });
});

it("never lets a camera move show the picture's edge", () => {
  for (const id of [...ids("zoom"), ...ids("camera")])
    for (const edge of [0, 100]) {
      const params = Object.fromEntries((EFFECTS_CATALOG.find((e) => e.id === id)!.data.params ?? []).filter((p) => typeof p.default === "number" && p.name !== "length" && p.name !== "frequency" && p.name !== "speed").map((p) => [p.name, edge ? p.max! : p.min!]));
      for (let t = 0; t <= 4; t += 0.05)
        for (const pass of at([fx(id, params)], t).effects.filter((e: ResolvedEffect) => e.effectId === "pass.transform")) {
          // Whatever lies past the edge mirrors the picture, so no move may open a gap.
          expect(pass.params.edge, id).not.toBe("transparent");
          expect(pass.params.scale === undefined || (pass.params.scale as number) > 0, id).toBe(true);
        }
    }
});

it("draws the same thing every time", () => {
  for (const id of Object.keys(EFFECT_RECIPES)) expect(at([fx(id)], 1.234), id).toEqual(at([fx(id)], 1.234));
});

describe("flashing", () => {
  it("is safe as the effects come, and is known for every one that flashes", () => {
    for (const e of EFFECTS_CATALOG) {
      if (flashRate(fx(e.id)) === null) continue;
      const rate = e.data.params!.find((p) => p.name === "frequency")!;
      expect(rate.default as number, e.id).toBeLessThanOrEqual(SAFE_FLASH_RATE);
    }
    expect(["flash", "strobe", "flicker"].every((id) => flashRate(fx(id)) !== null)).toBe(true);
    expect(flashRate(fx("blur"))).toBeNull();
    expect(flashRate(fx("strobe", { frequency: 9 }, 0))).toBeNull();
  });

  it("warns above three flashes a second", () => {
    const warnings = (frequency: number) => {
      return makeSession().transact("x", "t", (ctx) => {
        const clip = addMediaToTimeline(ctx, ctx.draft.media.med_a, {});
        applyEffect(ctx, ctx.draft.elements[clip.id], { effectId: "strobe", params: { frequency } });
      }).warnings.join(" ");
    };
    expect(warnings(3)).not.toMatch(/seizure|epilep/i);
    expect(warnings(8)).toMatch(/seizure|epilep/i);
  });
});

describe("following the beat", () => {
  const scaleAt = (every: number, beats: number[], t: number) => {
    const session = makeSession();
    let id = "";
    session.transact("x", "t", (ctx) => {
      const el = addMediaToTimeline(ctx, ctx.draft.media.med_a, {});
      id = el.id;
      applyEffect(ctx, el, { effectId: "zoom_pulse", timing: { mode: "beat", every } });
      ctx.draft.beatMarkers = beats.map((timeSeconds, i) => ({ id: `bm_${i}`, timeSeconds, strength: 1, source: "manual" as const }));
    });
    const layer = evaluateScene(session.state, t, { width: 1080, height: 1920 }).layers.find((l) => l.elementId === id) as unknown as Record<string, unknown>;
    return JSON.stringify([layer.width, layer.height, layer.cx, layer.cy, layer.effects]);
  };
  const rest = (every: number, beats: number[]) => scaleAt(every, beats, 0.2);

  it("moves the pulse when a beat marker moves", () => {
    expect(scaleAt(1, [1, 2], 1.05)).not.toBe(rest(1, [1, 2]));
    expect(scaleAt(1, [1.5, 2], 1.05)).toBe(rest(1, [1.5, 2]));
    expect(scaleAt(1, [1.5, 2], 1.55)).toBe(scaleAt(1, [1, 2], 1.05));
  });

  it("uses every second beat for Less", () => {
    const beats = [1, 2, 3];
    expect(scaleAt(2, beats, 1.05)).not.toBe(rest(2, beats));
    expect(scaleAt(2, beats, 2.05)).toBe(rest(2, beats));
    expect(scaleAt(2, beats, 3.05)).not.toBe(rest(2, beats));
  });
});
