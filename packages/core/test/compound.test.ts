import { describe, expect, it } from "vitest";
import {
  addMediaToTimeline,
  addText,
  breakApartCompound,
  buildAudioPlan,
  createCompound,
  duplicateElement,
  evaluateScene,
  inSequence,
  mainTrack,
  renameSequence,
  sceneMediaLayers,
  setTransform,
  splitElement,
  trimElement,
  trimEndTo,
  validateProject,
  type CompoundElement,
  type GroupLayer,
} from "../src/index.js";
import { makeSession } from "./fixtures.js";

const SIZE = { width: 1080, height: 1920 };

/** Main track: A (10 s) then B (8 s), with a title over 2..6 s and A's own sound. */
function setup() {
  const s = makeSession();
  const ids = s.transact("add", "t", (c) => {
    const a = addMediaToTimeline(c, c.draft.media.med_a, {}).id;
    const b = addMediaToTimeline(c, c.draft.media.med_b, {}).id;
    const title = addText(c, { text: "Hello", start: 2, duration: 4 }).id;
    return { a, b, title };
  }).result;
  return { s, ...ids };
}

const groupAt = (s: ReturnType<typeof makeSession>, t: number) => evaluateScene(s.state, t, SIZE).layers.find((l) => l.kind === "group") as GroupLayer | undefined;

describe("compound clips", () => {
  it("groups clips into one clip on the main track and draws them nested", () => {
    const { s, a, b, title } = setup();
    const before = [3, 12].map((t) => JSON.stringify(sceneMediaLayers(evaluateScene(s.state, t, SIZE)).map((l) => [l.mediaId, l.sourceSeconds])));
    const r = s.transact("group", "t", (c) => createCompound(c, [a, title], { name: "Intro" })).result;
    expect(validateProject(s.state)).toEqual([]);
    const main = mainTrack(s.state).elementIds;
    expect(main).toEqual([r.elementId, b]);
    expect(s.state.elements[a]).toBeUndefined();
    expect(s.state.elements[title]).toBeUndefined();
    const el = s.state.elements[r.elementId] as CompoundElement;
    expect(el).toMatchObject({ type: "compound", start: 0, duration: 10, name: "Intro", sourceInSourceSeconds: 0 });
    const seq = s.state.sequences![r.sequenceId];
    expect(Object.keys(seq.elements).sort()).toEqual([a, title].sort());
    expect(seq.tracks.map((t) => t.kind)).toEqual(["main", "text"]);
    // Same pictures as before, now inside a group.
    const g = groupAt(s, 3)!;
    expect(g.layers.map((l) => l.kind)).toEqual(["media", "text"]);
    expect(JSON.stringify(sceneMediaLayers(evaluateScene(s.state, 3, SIZE)).map((l) => [l.mediaId, l.sourceSeconds]))).toBe(before[0]);
    expect(JSON.stringify(sceneMediaLayers(evaluateScene(s.state, 12, SIZE)).map((l) => [l.mediaId, l.sourceSeconds]))).toBe(before[1]);
    expect(groupAt(s, 7)!.layers.map((l) => l.kind)).toEqual(["media"]);
  });

  it("moves, scales and fades the group as one picture", () => {
    const { s, a, title } = setup();
    const id = s.transact("group", "t", (c) => createCompound(c, [a, title]).elementId).result;
    s.transact("tf", "t", (c) => setTransform(c, c.draft.elements[id], { scale: 0.5, x: 0.25 }));
    const g = groupAt(s, 3)!;
    expect(g.width).toBeCloseTo(SIZE.width / 2);
    expect(g.height).toBeCloseTo(SIZE.height / 2);
    expect(g.cx).toBeCloseTo(SIZE.width / 4);
    // Inner layers keep their own (full-canvas) geometry.
    expect((g.layers[0] as { cx: number }).cx).toBeCloseTo(SIZE.width / 2);
  });

  it("splits and trims through the nested sequence", () => {
    const { s, a, title } = setup();
    const id = s.transact("group", "t", (c) => createCompound(c, [a, title]).elementId).result;
    const right = s.transact("split", "t", (c) => splitElement(c, c.draft.elements[id], 4)!.id).result;
    expect((s.state.elements[right] as CompoundElement).sourceInSourceSeconds).toBeCloseTo(4);
    const media = (t: number) => sceneMediaLayers(evaluateScene(s.state, t, SIZE))[0];
    expect(media(5).sourceSeconds).toBeCloseTo(5);
    s.transact("trim", "t", (c) => trimElement(c, c.draft.elements[right], "left", 1));
    expect((s.state.elements[right] as CompoundElement).sourceInSourceSeconds).toBeCloseTo(5);
    expect(media(4.5).sourceSeconds).toBeCloseTo(5.5);
    // Extending stops at the start of the sequence.
    const res = s.transact("ext", "t", (c) => trimElement(c, c.draft.elements[id], "left", -3));
    expect(res.warnings.join(" ")).toMatch(/extended only/);
    expect(validateProject(s.state)).toEqual([]);
  });

  it("plays the sound inside, cut to the clip and moved with it", () => {
    const { s, a, title } = setup();
    const id = s.transact("group", "t", (c) => createCompound(c, [a, title]).elementId).result;
    const right = s.transact("split", "t", (c) => splitElement(c, c.draft.elements[id], 6)!.id).result;
    s.transact("v", "t", (c) => {
      const el = c.draft.elements[right] as CompoundElement;
      el.volume = 0.5;
    });
    const plan = buildAudioPlan(s.state);
    const inner = plan.filter((p) => p.mediaId === "med_a");
    expect(inner.map((p) => [p.startSeconds, p.durationSeconds, p.sourceInSourceSeconds, p.volume])).toEqual([
      [0, 6, 0, 1],
      [6, 4, 6, 0.5],
    ]);
    expect(inner[1].elementId).toBe(`${right}/${a}`);
    s.transact("mute", "t", (c) => {
      (c.draft.elements[id] as CompoundElement).muted = true;
    });
    expect(buildAudioPlan(s.state).filter((p) => p.mediaId === "med_a")).toHaveLength(1);
  });

  it("reuses one sequence in several clips", () => {
    const { s, a, title } = setup();
    const r = s.transact("group", "t", (c) => createCompound(c, [a, title])).result;
    const copy = s.transact("dup", "t", (c) => duplicateElement(c, c.draft.elements[r.elementId]).id).result;
    expect((s.state.elements[copy] as CompoundElement).sequenceId).toBe(r.sequenceId);
    expect(validateProject(s.state)).toEqual([]);
    // Breaking one apart keeps the sequence for the other.
    s.transact("break", "t", (c) => breakApartCompound(c, c.draft.elements[copy]));
    expect(s.state.sequences![r.sequenceId]).toBeDefined();
    s.transact("break", "t", (c) => breakApartCompound(c, c.draft.elements[r.elementId]));
    expect(s.state.sequences![r.sequenceId]).toBeUndefined();
    expect(validateProject(s.state)).toEqual([]);
  });

  it("breaks apart into the clips it showed, trimmed to its window", () => {
    const { s, a, b, title } = setup();
    const id = s.transact("group", "t", (c) => createCompound(c, [a, title]).elementId).result;
    s.transact("trim", "t", (c) => trimElement(c, c.draft.elements[id], "left", 3));
    // Trimmed window 3..10 of the sequence, at timeline 0..7; the title (2..6) keeps 3..6.
    const ids = s.transact("break", "t", (c) => breakApartCompound(c, c.draft.elements[id])).result;
    expect(ids).toHaveLength(2);
    const main = mainTrack(s.state).elementIds;
    expect(main).toHaveLength(2);
    expect(main[1]).toBe(b);
    const video = s.state.elements[main[0]];
    expect(video).toMatchObject({ type: "video", start: 0, duration: 7, sourceInSourceSeconds: 3 });
    const text = Object.values(s.state.elements).find((e) => e.type === "text")!;
    expect(text.start).toBeCloseTo(0);
    expect(text.duration).toBeCloseTo(3);
    expect(validateProject(s.state)).toEqual([]);
    // Undo brings the compound back.
    s.undo();
    expect(s.state.elements[id].type).toBe("compound");
  });

  it("groups overlay-only selections onto an overlay lane and refuses gaps on the main track", () => {
    const { s, a, b, title } = setup();
    const r = s.transact("group", "t", (c) => createCompound(c, [title])).result;
    const el = s.state.elements[r.elementId];
    expect(s.state.tracks.find((t) => t.id === el.trackId)!.kind).toBe("overlay");
    expect(el.start).toBe(2);
    const s2 = makeSession();
    const ids = s2.transact("add", "t", (c) => [a, b, a].map(() => addMediaToTimeline(c, c.draft.media.med_b, {}).id)).result;
    expect(() => s2.transact("g", "t", (c) => createCompound(c, [ids[0], ids[2]]))).toThrow(/next to each other/);
  });

  it("nests compound clips inside compound clips", () => {
    const { s, a, b, title } = setup();
    const inner = s.transact("g1", "t", (c) => createCompound(c, [a, title]).elementId).result;
    const outer = s.transact("g2", "t", (c) => createCompound(c, [inner, b])).result;
    expect(validateProject(s.state)).toEqual([]);
    const g = groupAt(s, 3)!;
    expect(g.elementId).toBe(outer.elementId);
    expect(g.layers[0].kind).toBe("group");
    expect(sceneMediaLayers(evaluateScene(s.state, 12, SIZE))[0].mediaId).toBe("med_b");
    expect(buildAudioPlan(s.state).map((p) => p.mediaId).sort()).toEqual(["med_a", "med_b"]);
  });
});

describe("compound clips on the clipboard", () => {
  it("brings the nested sequence along to another project", async () => {
    const { copyElements, pasteElements } = await import("../src/index.js");
    const { s, a, title } = setup();
    const r = s.transact("group", "t", (c) => createCompound(c, [a, title])).result;
    const clip = copyElements(s.state, [r.elementId]);
    expect(clip.sequences?.map((q) => q.id)).toEqual([r.sequenceId]);
    const other = makeSession((p) => {
      p.media = {};
    });
    const [pasted] = other.transact("paste", "t", (c) => pasteElements(c, clip, 0)).result;
    const pastedSeq = (other.state.elements[pasted] as CompoundElement).sequenceId;
    expect(Object.keys(other.state.sequences!)).toEqual([pastedSeq]);
    expect(evaluateScene(other.state, 3, SIZE).layers.find((l) => l.kind === "group")).toBeDefined();
    // Within the same project the copy shares the sequence.
    const [again] = s.transact("paste", "t", (c) => pasteElements(c, clip, 0)).result;
    expect((s.state.elements[again] as CompoundElement).sequenceId).toBe(r.sequenceId);
    expect(other.state.media.med_a).toBeDefined();
    expect(validateProject(other.state)).toEqual([]);
  });
});

describe("in-place compound clip editing", () => {
  it("edits clips inside a nested sequence, clamps parent duration, and keeps invariants valid", () => {
    const { s, a, title } = setup();
    const r = s.transact("group", "t", (c) => createCompound(c, [a, title], { name: "Intro" })).result;
    const dup = s.transact("dup", "t", (c) => duplicateElement(c, c.draft.elements[r.elementId]).id).result;
    expect(s.state.sequences![r.sequenceId].durationSeconds).toBeCloseTo(10);

    // Rename propagates to compound clips using the old name.
    s.transact("rename", "t", (c) => renameSequence(c, r.sequenceId, "Opening"));
    expect(s.state.sequences![r.sequenceId].name).toBe("Opening");
    expect(s.state.elements[r.elementId].name).toBe("Opening");
    expect(s.state.elements[dup].name).toBe("Opening");

    // Trim the inner main clip from 10s down to 5s inside the sequence.
    s.transact("trimInner", "t", (c) =>
      inSequence(c, r.sequenceId, (sub) => trimEndTo(sub, sub.draft.elements[a], 5)),
    );
    expect(s.state.sequences![r.sequenceId].durationSeconds).toBeCloseTo(6); // title still runs 2..6
    expect(s.state.elements[r.elementId].duration).toBeCloseTo(6);
    expect(s.state.elements[dup].duration).toBeCloseTo(6);
    expect(validateProject(s.state)).toEqual([]);

    // Undo restores the sequence length and both compound clips cleanly.
    s.undo();
    expect(s.state.sequences![r.sequenceId].durationSeconds).toBeCloseTo(10);
    expect(s.state.elements[r.elementId].duration).toBeCloseTo(10);
    expect(validateProject(s.state)).toEqual([]);
  });

  it("splits clips inside a nested sequence cleanly", () => {
    const { s, a, title } = setup();
    const r = s.transact("group", "t", (c) => createCompound(c, [a, title])).result;
    const createdId = s.transact("splitInner", "t", (c) =>
      inSequence(c, r.sequenceId, (sub) => splitElement(sub, sub.draft.elements[a], 4)?.id ?? null),
    ).result;
    expect(createdId).toBeTruthy();
    expect(s.state.sequences![r.sequenceId].tracks[0].elementIds).toHaveLength(2);
    expect(validateProject(s.state)).toEqual([]);
  });
});
