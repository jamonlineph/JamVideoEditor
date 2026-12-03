import { describe, expect, it } from "vitest";
import { addMediaToTimeline, cropInPlace, mediaElementPixelRect, setCrop, type Crop, type VideoElement } from "../src/index.js";
import { makeSession } from "./fixtures.js";

/** Where a point of the source (u, v in 0..1) lands on the canvas, in pixels. */
function sourcePoint(s: ReturnType<typeof makeSession>, id: string, u: number, v: number) {
  const el = s.state.elements[id] as VideoElement;
  const media = s.state.media[el.mediaId];
  const c: Crop = el.crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
  const r = mediaElementPixelRect(s.state.canvas, el.transform, { width: media.width!, height: media.height! }, el.crop);
  let lx = ((u - c.left) / (1 - c.left - c.right) - 0.5) * r.width;
  let ly = ((v - c.top) / (1 - c.top - c.bottom) - 0.5) * r.height;
  if (el.flip.horizontal) lx = -lx;
  if (el.flip.vertical) ly = -ly;
  const a = (r.rotationDegrees * Math.PI) / 180;
  return { x: r.cx + lx * Math.cos(a) - ly * Math.sin(a), y: r.cy + lx * Math.sin(a) + ly * Math.cos(a) };
}

function clip(edit: (el: VideoElement) => void = () => {}) {
  const s = makeSession();
  const id = s.transact("add", "t", (c) => {
    const el = addMediaToTimeline(c, c.draft.media.med_b, {}) as VideoElement;
    edit(el);
    return el.id;
  }).result;
  return { s, id };
}

describe("crop in place", () => {
  const cases: [string, (el: VideoElement) => void][] = [
    ["plain", () => {}],
    ["moved, scaled, rotated and flipped", (el) => {
      Object.assign(el.transform, { x: 0.4, y: 0.6, scale: 0.7, rotationDegrees: 30 });
      el.flip.horizontal = true;
    }],
    ["already cropped", (el) => {
      el.crop = { left: 0.1, top: 0.05, right: 0, bottom: 0.2 };
    }],
  ];
  for (const [name, edit] of cases) {
    it(`keeps the kept picture where it was (${name})`, () => {
      const { s, id } = clip(edit);
      const points = [[0.3, 0.3], [0.8, 0.35], [0.5, 0.7]].map(([u, v]) => ({ u, v, at: sourcePoint(s, id, u, v) }));
      s.transact("crop", "t", (c) => cropInPlace(c, c.draft.elements[id], { left: 0.25, top: 0.2, right: 0.15, bottom: 0.25 }));
      for (const p of points) {
        const now = sourcePoint(s, id, p.u, p.v);
        expect(now.x).toBeCloseTo(p.at.x, 3);
        expect(now.y).toBeCloseTo(p.at.y, 3);
      }
    });
  }

  it("is one undo step, and a plain crop re-fits instead", () => {
    const { s, id } = clip();
    const before = s.state.elements[id] as VideoElement;
    s.transact("crop", "t", (c) => cropInPlace(c, c.draft.elements[id], { left: 0.3, top: 0, right: 0, bottom: 0 }));
    expect((s.state.elements[id] as VideoElement).transform.x).not.toBe(before.transform.x);
    s.undo();
    expect(s.state.elements[id]).toEqual(before);
    s.transact("crop", "t", (c) => setCrop(c, c.draft.elements[id], { left: 0.3, top: 0, right: 0, bottom: 0 }));
    expect((s.state.elements[id] as VideoElement).transform).toEqual(before.transform);
  });
});
