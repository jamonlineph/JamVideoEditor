import { describe, expect, it } from "vitest";
import { dragCrop, fitAspect, lockRatio, MIN_CROP, toScreenCrop } from "../src/ui/cropMath.js";

const none = { left: 0, top: 0, right: 0, bottom: 0 };
const width = (c: typeof none) => 1 - c.left - c.right;
const height = (c: typeof none) => 1 - c.top - c.bottom;
/** Pixel ratio of a window on a frame of aspect `media`. */
const ratioOf = (c: typeof none, media: number) => (width(c) * media) / height(c);
const inside = (c: typeof none) => {
  for (const v of Object.values(c)) {
    expect(v).toBeGreaterThanOrEqual(-1e-9);
    expect(v).toBeLessThanOrEqual(1);
  }
  expect(width(c)).toBeGreaterThanOrEqual(MIN_CROP - 1e-9);
  expect(height(c)).toBeGreaterThanOrEqual(MIN_CROP - 1e-9);
};

describe("crop handles", () => {
  it("drags edges and corners freely, and never past the frame or each other", () => {
    expect(dragCrop(none, "l", 0.2, 0, null, 16 / 9)).toEqual({ left: 0.2, right: 0, top: 0, bottom: 0 });
    const br = dragCrop(none, "br", -0.3, -0.1, null, 16 / 9);
    expect(br.right).toBeCloseTo(0.3);
    expect(br.bottom).toBeCloseTo(0.1);
    inside(dragCrop(none, "l", 2, 0, null, 1));
    inside(dragCrop(none, "tl", -1, -1, null, 1));
    expect(dragCrop(none, "r", 0.5, 0, null, 1).right).toBe(0);
  });

  it("moves the window without resizing it", () => {
    const start = { left: 0.2, right: 0.3, top: 0.1, bottom: 0.4 };
    const moved = dragCrop(start, "move", 0.5, -0.5, null, 1);
    expect(width(moved)).toBeCloseTo(width(start));
    expect(height(moved)).toBeCloseTo(height(start));
    expect(moved.right).toBeCloseTo(0);
    expect(moved.top).toBeCloseTo(0);
  });

  it("keeps a locked aspect from every handle", () => {
    const media = 16 / 9;
    const start = fitAspect(1, media);
    expect(ratioOf(start, media)).toBeCloseTo(1);
    for (const h of ["l", "r", "t", "b", "tl", "tr", "bl", "br"] as const) {
      for (const [du, dv] of [[0.1, 0.05], [-0.2, -0.3], [0.6, 0.6]]) {
        const c = dragCrop(start, h, du, dv, 1, media);
        inside(c);
        expect(ratioOf(c, media)).toBeCloseTo(1, 6);
      }
    }
    // A corner pivots on the opposite corner.
    const c = dragCrop(start, "br", -0.1, -0.1, 1, media);
    expect(c.left).toBeCloseTo(start.left);
    expect(c.top).toBeCloseTo(start.top);
  });

  it("works out lock ratios and the screen side of flipped clips", () => {
    expect(lockRatio("free", 2)).toBeNull();
    expect(lockRatio("original", 2)).toBe(2);
    expect(lockRatio("9:16", 2)).toBeCloseTo(0.5625);
    const crop = { left: 0.1, right: 0.2, top: 0.3, bottom: 0 };
    expect(toScreenCrop(crop, { horizontal: true, vertical: false })).toEqual({ left: 0.2, right: 0.1, top: 0.3, bottom: 0 });
    expect(toScreenCrop(toScreenCrop(crop, { horizontal: true, vertical: true }), { horizontal: true, vertical: true })).toEqual(crop);
  });
});
