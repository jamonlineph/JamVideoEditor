import { describe, expect, it } from "vitest";
import {
  canvasPixelSize,
  centerCropToAspect,
  dbToGain,
  gainToDb,
  mediaElementPixelRect,
  snapProjectFrame,
  sourceFrameCeil,
  toFrame,
  exactFps,
  fpsRational,
  formatTimecode,
  frameTimes,
  frameToSeconds,
  aspectValue,
  addMediaToTimeline,
  defaultTransform,
  parseHex,
  toHex,
  HexColor,
} from "../src/index.js";
import { makeSession } from "./fixtures.js";

describe("units", () => {
  it("converts gain and dB (10x = +20 dB)", () => {
    expect(gainToDb(1)).toBeCloseTo(0);
    expect(gainToDb(10)).toBeCloseTo(20);
    expect(gainToDb(0)).toBe(-Infinity);
    expect(dbToGain(20)).toBeCloseTo(10);
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3);
    expect(dbToGain(40)).toBe(10);
  });

  it("snaps to frames", () => {
    expect(toFrame(1.0166, 30)).toBe(30);
    expect(snapProjectFrame(1.02, 30)).toBeCloseTo(1.0333333, 6);
    expect(sourceFrameCeil(1.01, 24)).toBeCloseTo(25 / 24, 9);
    expect(sourceFrameCeil(1, 24)).toBe(1);
  });

  it("treats 23.976, 29.97 and 59.94 as exact 1001 rationals", () => {
    expect(exactFps(29.97)).toBe(30000 / 1001);
    expect(exactFps(30000 / 1001)).toBe(30000 / 1001);
    expect(exactFps(23.976)).toBe(24000 / 1001);
    expect(exactFps(59.94)).toBe(60000 / 1001);
    expect(exactFps(25)).toBe(25);
    expect(fpsRational(29.97)).toBe("30000/1001");
    expect(fpsRational(59.94)).toBe("60000/1001");
    expect(fpsRational(30)).toBe("30");
    expect(fpsRational(12.5)).toBe("12.5");
  });

  it("does not drift over a 10-minute timeline at 29.97 fps", () => {
    // 10 minutes at 30000/1001 is 17982.018 frames; frame 17982 starts at exactly 17982 * 1001/30000 s.
    expect(toFrame(600, 29.97)).toBe(17982);
    expect(frameToSeconds(17982, 29.97)).toBe(599.9994);
    // An hour: 107892.1 frames at the exact rate; the 29.97 approximation would place frame 107892 at 3600.0 s.
    expect(frameToSeconds(107892, 29.97)).toBe(3599.9964);
    const s = makeSession((p) => {
      p.canvas.fps = 29.97;
      p.media.med_long = { id: "med_long", kind: "image", name: "long.png", path: "/tmp/long.png", width: 1080, height: 1920, hasVideo: true, hasAudio: false, sizeBytes: 1, importedAt: 0 };
    });
    s.transact("add", "t", (c) => {
      const el = addMediaToTimeline(c, c.draft.media.med_long, {});
      el.duration = 600;
    });
    const times = frameTimes(s.state);
    expect(times).toHaveLength(17982);
    // Frame n sits exactly at n * 1001/30000 s, so frame and audio sample positions stay locked.
    expect(times[17981]).toBeCloseTo((17981 * 1001) / 30000, 9);
    expect(600 - (times[17981] + 1001 / 30000)).toBeLessThan(1001 / 30000);
  });

  it("formats drop-frame timecode at 29.97 and 59.94", () => {
    const at = (frame: number, fps: number) => formatTimecode(frame / exactFps(fps), fps);
    expect(at(0, 29.97)).toBe("00:00;00");
    expect(at(1799, 29.97)).toBe("00:59;29");
    expect(at(1800, 29.97)).toBe("01:00;02"); // ;00 and ;01 are skipped at each minute
    expect(at(17981, 29.97)).toBe("09:59;29");
    expect(at(17982, 29.97)).toBe("10:00;00"); // ...except every tenth
    expect(formatTimecode(600, 29.97)).toBe("10:00;00"); // keeps up with the clock
    expect(at(3600, 59.94)).toBe("01:00;04");
    expect(formatTimecode(600, 59.94)).toBe("10:00;00");
    expect(formatTimecode(61.5, 30)).toBe("01:01:15");
    expect(formatTimecode(1 - 1e-4, 23.976)).toBe("00:00:23");
  });

  it("validates colors", () => {
    expect(HexColor.parse("#ff00aa")).toBe("#ff00aa");
    expect(() => HexColor.parse("red")).toThrow();
    expect(parseHex("#FF000080").a).toBeCloseTo(0.5, 2);
    expect(toHex({ r: 255, g: 0, b: 0, a: 1 })).toBe("#FF0000");
  });
});

describe("canvas", () => {
  it("derives pixel sizes from aspect and short-side resolution", () => {
    expect(canvasPixelSize({ aspectRatio: "9:16", resolution: "1080p" })).toEqual({ width: 1080, height: 1920 });
    expect(canvasPixelSize({ aspectRatio: "16:9", resolution: "1080p" })).toEqual({ width: 1920, height: 1080 });
    expect(canvasPixelSize({ aspectRatio: "4:5", resolution: "1080p" })).toEqual({ width: 1080, height: 1350 });
    expect(canvasPixelSize({ aspectRatio: "1:1", resolution: "4K" })).toEqual({ width: 2160, height: 2160 });
  });

  it("preserves normalized placement across aspect/resolution changes", () => {
    const t = defaultTransform({ x: 0.25, y: 0.8, scale: 0.5, fit: "contain" });
    const media = { width: 1920, height: 1080 };
    for (const aspectRatio of ["9:16", "16:9", "1:1", "4:5", "5:4"] as const) {
      for (const resolution of ["720p", "1080p", "2K", "4K"] as const) {
        const c = canvasPixelSize({ aspectRatio, resolution });
        const r = mediaElementPixelRect({ aspectRatio, resolution }, t, media);
        expect(r.cx / c.width).toBeCloseTo(0.25, 9);
        expect(r.cy / c.height).toBeCloseTo(0.8, 9);
        // contain at scale 0.5 => element fits within half the canvas in at least one axis
        expect(Math.max(r.width / c.width, r.height / c.height)).toBeCloseTo(0.5, 9);
      }
    }
  });

  it("supports 4:3, 3:4, 21:9 and 2:3 canvases", () => {
    expect(canvasPixelSize({ aspectRatio: "4:3", resolution: "1080p" })).toEqual({ width: 1440, height: 1080 });
    expect(canvasPixelSize({ aspectRatio: "3:4", resolution: "1080p" })).toEqual({ width: 1080, height: 1440 });
    expect(canvasPixelSize({ aspectRatio: "21:9", resolution: "1080p" })).toEqual({ width: 2520, height: 1080 });
    expect(canvasPixelSize({ aspectRatio: "2:3", resolution: "720p" })).toEqual({ width: 720, height: 1080 });
    expect(canvasPixelSize({ aspectRatio: "5:4", resolution: "1080p" })).toEqual({ width: 1350, height: 1080 });
    expect(canvasPixelSize({ aspectRatio: "9:16", resolution: "2K" })).toEqual({ width: 1440, height: 2560 });
    expect(aspectValue("21:9")).toBeCloseTo(2.3333, 4);
  });

  it("center-crops to a target aspect", () => {
    const crop = centerCropToAspect({ width: 1920, height: 1080 }, 1);
    expect(crop.left).toBeCloseTo((1 - 1080 / 1920) / 2, 9);
    expect(crop.top).toBe(0);
  });
});
