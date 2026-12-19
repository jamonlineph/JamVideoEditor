import { describe, expect, it } from "vitest";
import { AUDIO_EFFECTS_CATALOG, SFX_CATALOG } from "@jamcut/core";
import { audioEffectFilters, pitchShiftFilters, synthesizeSfx } from "../src/index.js";

describe("procedural SFX synthesizer", () => {
  it("synthesizes every catalog SFX deterministically with finite non-silent stereo PCM", () => {
    for (const item of SFX_CATALOG) {
      const a = synthesizeSfx(item.id, { durationSeconds: Math.min(item.data.defaultDurationSeconds, 0.5), sampleRate: 16000 });
      const b = synthesizeSfx(item.id, { durationSeconds: Math.min(item.data.defaultDurationSeconds, 0.5), sampleRate: 16000 });
      expect(a.channels).toBe(2);
      expect(a.samples.length).toBe(b.samples.length);
      expect(a.samples.length % 2).toBe(0);
      let peak = 0;
      for (let i = 0; i < a.samples.length; i++) {
        expect(Number.isFinite(a.samples[i])).toBe(true);
        expect(a.samples[i]).toBe(b.samples[i]);
        const v = Math.abs(a.samples[i]);
        if (v > peak) peak = v;
      }
      expect(peak, `${item.id} should be audible`).toBeGreaterThan(0.01);
    }
  });

  it("maps every audio effect preset and pitch shift to FFmpeg filter stages", () => {
    expect(pitchShiftFilters(0)).toEqual([]);
    expect(pitchShiftFilters(12).join(",")).toContain("atempo=0.5");
    expect(pitchShiftFilters(-12).join(",")).toContain("atempo=2.0");

    for (const fx of AUDIO_EFFECTS_CATALOG) {
      const filters = audioEffectFilters({ instanceId: "fx_1", effectId: fx.id, intensity: 80, params: {} });
      expect(filters.length, `${fx.id} should emit filters`).toBeGreaterThan(0);
      expect(audioEffectFilters({ instanceId: "fx_1", effectId: fx.id, intensity: 0, params: {} })).toEqual([]);
    }
  });
});
