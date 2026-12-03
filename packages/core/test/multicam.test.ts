import { describe, expect, it } from "vitest";
import { createMulticam, evaluateScene, mainTrack, switchAngle, validateProject, type AudioElement, type MediaLayer, type VideoElement } from "../src/index.js";
import { makeSession } from "./fixtures.js";

// Angle A (10 s) starts the clock; angle B (8 s) started 1.5 s later; a recorder (30 s) 4 s earlier.
const ANGLES = [
  { mediaId: "med_a", offsetSeconds: 0, label: "Wide" },
  { mediaId: "med_b", offsetSeconds: 1.5, label: "Close" },
];
const RECORDER = { mediaId: "med_music", offsetSeconds: -4 };

function setup(audio?: { mediaId: string; offsetSeconds: number }) {
  const s = makeSession();
  const r = s.transact("mc", "t", (c) => createMulticam(c, { name: "Interview", angles: ANGLES, ...(audio ? { audio } : {}) })).result;
  return { s, ...r };
}

/** Clock time shown by the main track at timeline time t. */
function clockAt(s: ReturnType<typeof makeSession>, t: number) {
  const layer = evaluateScene(s.state, t, { width: 1920, height: 1080 }).layers.find((l) => l.kind === "media") as MediaLayer;
  const el = s.state.elements[layer.elementId] as VideoElement;
  const group = s.state.multicams![el.multicam!.groupId];
  return { clock: layer.sourceSeconds + group.angles[el.multicam!.angle].offsetSeconds, media: el.mediaId, angle: el.multicam!.angle };
}

describe("multicam", () => {
  it("lays out the stretch every angle covers, with one audio track", () => {
    const { s, groupId, videoElementId, audioElementId } = setup(RECORDER);
    const video = s.state.elements[videoElementId] as VideoElement;
    const audio = s.state.elements[audioElementId] as AudioElement;
    // Overlap on the clock: 1.5 .. 9.5 (B runs 1.5 .. 9.5; A 0 .. 10; recorder -4 .. 26).
    expect(video.duration).toBeCloseTo(8);
    expect(video.sourceInSourceSeconds).toBeCloseTo(1.5);
    expect(video.audioDetached).toBe(true);
    expect(video.multicam).toEqual({ groupId, angle: 0 });
    expect(audio.mediaId).toBe("med_music");
    expect(audio.sourceInSourceSeconds).toBeCloseTo(5.5);
    expect(audio.start).toBe(video.start);
    expect(audio.duration).toBeCloseTo(8);
    expect(s.state.multicams![groupId].angles.map((a) => a.label)).toEqual(["Wide", "Close"]);
    expect(validateProject(s.state)).toEqual([]);
  });

  it("defaults the audio to the first angle that has sound", () => {
    const { s, audioElementId } = setup();
    expect((s.state.elements[audioElementId] as AudioElement).mediaId).toBe("med_a");
  });

  it("cuts to another angle without losing sync", () => {
    const { s, videoElementId } = setup(RECORDER);
    const before = clockAt(s, 5);
    const ids = s.transact("cut", "t", (c) => switchAngle(c, c.draft.elements[videoElementId], 1, 3)).result;
    expect(mainTrack(s.state).elementIds).toHaveLength(2);
    const right = s.state.elements[ids[0]] as VideoElement;
    expect(right.mediaId).toBe("med_b");
    expect(right.multicam!.angle).toBe(1);
    expect(right.name).toBe("Interview · Close");
    // The same moment on the clock, now from the other camera.
    const after = clockAt(s, 5);
    expect(after.media).toBe("med_b");
    expect(after.clock).toBeCloseTo(before.clock, 6);
    expect(clockAt(s, 1).media).toBe("med_a");
    expect(validateProject(s.state)).toEqual([]);
  });

  it("switches a range and back", () => {
    const { s, videoElementId } = setup(RECORDER);
    s.transact("cut", "t", (c) => switchAngle(c, c.draft.elements[videoElementId], 1, 2, 4));
    expect(mainTrack(s.state).elementIds.map((id) => (s.state.elements[id] as VideoElement).mediaId)).toEqual(["med_a", "med_b", "med_a"]);
    expect(clockAt(s, 4.5).clock).toBeCloseTo(4.5 + 1.5, 6);
    // Switching a whole piece at its start does not split it.
    const middle = mainTrack(s.state).elementIds[1];
    s.transact("back", "t", (c) => switchAngle(c, c.draft.elements[middle], 0, c.draft.elements[middle].start));
    expect(mainTrack(s.state).elementIds).toHaveLength(3);
    expect((s.state.elements[middle] as VideoElement).mediaId).toBe("med_a");
  });

  it("refuses angles that do not exist or were not recording", () => {
    const { s, videoElementId } = setup(RECORDER);
    expect(() => s.transact("x", "t", (c) => switchAngle(c, c.draft.elements[videoElementId], 5, 3))).toThrow(/does not exist/);
    // Stretch the clip past the end of angle B, then ask for B there.
    s.transact("stretch", "t", (c) => {
      const el = c.draft.elements[videoElementId] as VideoElement;
      el.sourceDurationSourceSeconds = 8.4;
      el.duration = 8.4;
    });
    expect(() => s.transact("x", "t", (c) => switchAngle(c, c.draft.elements[videoElementId], 1, 0))).toThrow(/was not recording/);
  });

  it("refuses angles that never overlap", () => {
    const s = makeSession();
    expect(() => s.transact("mc", "t", (c) => createMulticam(c, { angles: [ANGLES[0], { ...ANGLES[1], offsetSeconds: 20 }] }))).toThrow(/do not overlap/);
  });
});
