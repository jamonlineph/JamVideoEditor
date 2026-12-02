import { describe, expect, it } from "vitest";
import { addMediaToTimeline, freezeFrame, freezeSourceTime, type MediaAsset, type VideoElement } from "../src/index.js";
import { makeSession } from "./fixtures.js";

const STILL: MediaAsset = { id: "med_still", kind: "image", name: "still.png", path: "/tmp/still.png", width: 1080, height: 1920, hasVideo: true, hasAudio: false, sizeBytes: 1, importedAt: 0 };

function withClip(edit: (el: VideoElement) => void = () => {}) {
  const s = makeSession((p) => {
    p.media.med_still = STILL;
  });
  let id = "";
  s.transact("add", "t", (c) => {
    const el = addMediaToTimeline(c, c.draft.media.med_a, {}) as VideoElement;
    id = el.id;
    edit(el);
  });
  return { s, id };
}

describe("freeze frame", () => {
  it("holds the frame shown at that time, with speed and reverse", () => {
    const plain = withClip();
    expect(freezeSourceTime(plain.s.state, plain.s.state.elements[plain.id] as VideoElement, 4)).toBeCloseTo(4);
    const fast = withClip((el) => {
      el.speed = { mode: "constant", rate: 2 };
      el.duration = 5;
    });
    expect(freezeSourceTime(fast.s.state, fast.s.state.elements[fast.id] as VideoElement, 1)).toBeCloseTo(2);
    const reversed = withClip((el) => {
      el.reversed = true;
    });
    expect(freezeSourceTime(reversed.s.state, reversed.s.state.elements[reversed.id] as VideoElement, 1)).toBeCloseTo(9);
    // At the very end it holds the last frame shown, not one past it.
    expect(freezeSourceTime(plain.s.state, plain.s.state.elements[plain.id] as VideoElement, 10)).toBeLessThan(10);
  });

  it("splits the clip and inserts a still that keeps the clip's look", () => {
    const { s, id } = withClip((el) => {
      el.opacity = 0.8;
      el.transform.scale = 1.2;
    });
    const res = s.transact("freeze", "t", (c) => freezeFrame(c, c.draft.elements[id] as VideoElement, 4, c.draft.media.med_still, 2));
    const main = s.state.tracks[0].elementIds.map((e) => s.state.elements[e]);
    expect(main.map((e) => e.type)).toEqual(["video", "image", "video"]);
    expect(main[1].id).toBe(res.result.id);
    expect(main[1].start).toBeCloseTo(4);
    expect(main[2].start).toBeCloseTo(6);
    expect(main[1].type === "image" && main[1].opacity).toBe(0.8);
    expect(main[1].type === "image" && main[1].transform.scale).toBe(1.2);
  });

  it("inserts before or after the clip at its edges", () => {
    const { s, id } = withClip();
    s.transact("freeze", "t", (c) => freezeFrame(c, c.draft.elements[id] as VideoElement, 0, c.draft.media.med_still, 1));
    expect(s.state.tracks[0].elementIds.map((e) => s.state.elements[e].type)).toEqual(["image", "video"]);
    s.transact("freeze", "t", (c) => freezeFrame(c, c.draft.elements[id] as VideoElement, 11, c.draft.media.med_still, 1));
    expect(s.state.tracks[0].elementIds.map((e) => s.state.elements[e].type)).toEqual(["image", "video", "image"]);
  });
});
