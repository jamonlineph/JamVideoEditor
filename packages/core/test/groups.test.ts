import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addMediaToTimeline, addShape, addSticker, addText, alignElements, copyElements, deleteElements, duplicateElement, duplicateElements, elementBoxes, evaluateScene, groupElements, mainTrack, migrateProject, moveElement, moveElements,
  nudgeElements, pasteElements, setCanvas, setCrop, setKeyframe, setLocked, setOpacity, setRippleTiers, setSmooth, setSpeed, setSpeedCurve, setStabilization, smoothFits, smoothNeeds, splitElement, trimElement, ungroupElements, withGroups, type Scene, type VideoElement,
  SCHEMA_VERSION, allElements, createCompound, isLocked,
} from "../src/index.js";
import { makeSession } from "./fixtures.js";

/** Two main clips of 10 and 8 seconds, with a title, a sticker, a sound effect and music over the second. */
function setup() {
  const s = makeSession();
  const ids = s.transact("add", "t", (ctx) => {
    const m = ctx.draft.media;
    const a = addMediaToTimeline(ctx, m.med_a, {}).id;
    const b = addMediaToTimeline(ctx, m.med_b, {}).id;
    ctx.draft.elements[b].start = 10;
    return {
      a, b,
      title: addText(ctx, { text: "Hello", start: 11, duration: 2 }).id,
      sticker: addSticker(ctx, { stickerId: "heart", start: 12, duration: 2 }).id,
      sfx: addMediaToTimeline(ctx, m.med_music, { start: 11, role: "sfx", durationSeconds: 1 }).id,
      music: addMediaToTimeline(ctx, m.med_music, { start: 12, role: "music", durationSeconds: 3 }).id,
    };
  }).result;
  const el = (id: string) => s.state.elements[id];
  return { s, el, ...ids, do: <R,>(fn: Parameters<typeof s.transact<R>>[2]) => s.transact("edit", "t", fn) };
}

describe("groups", () => {
  it("group, move together, and come apart again", () => {
    const { s, el, title, sticker, ...x } = setup();
    x.do((ctx) => groupElements(ctx, [title, sticker]));
    expect(el(title).groupId).toBeTruthy();
    expect(withGroups(s.state, [title]).sort()).toEqual([title, sticker].sort());
    x.do((ctx) => moveElements(ctx, [title, sticker], 1.5));
    expect([el(title).start, el(sticker).start]).toEqual([12.5, 13.5]);
    // Nothing goes before the start, and the distance stays.
    x.do((ctx) => moveElements(ctx, [title, sticker], -100));
    expect([el(title).start, el(sticker).start]).toEqual([0, 1]);
    s.undo();
    expect([el(title).start, el(sticker).start]).toEqual([12.5, 13.5]);
    x.do((ctx) => ungroupElements(ctx, [sticker]));
    expect(el(title).groupId ?? el(sticker).groupId).toBeUndefined();
    expect(() => x.do((ctx) => groupElements(ctx, [title]))).toThrow(/at least two/);
  });

  it("joins whole groups, and is gone when one is left", () => {
    const { s, el, a, b, title, sticker, sfx, ...x } = setup();
    x.do((ctx) => groupElements(ctx, [title, sticker]));
    x.do((ctx) => groupElements(ctx, [title, sfx]));
    expect(new Set([title, sticker, sfx].map((id) => el(id).groupId)).size).toBe(1);
    x.do((ctx) => deleteElements(ctx, withGroups(s.state, [title]).slice(0, 2)));
    expect(Object.values(s.state.elements).some((e) => e.groupId)).toBe(false);
    void [a, b];
  });

  it("keeps main clips gapless and what lies on them with them", () => {
    const { s, el, a, b, title, ...x } = setup();
    x.do((ctx) => groupElements(ctx, [b, title]));
    x.do((ctx) => moveElements(ctx, [b, title], -9));
    expect(mainTrack(s.state).elementIds).toEqual([b, a]);
    expect([el(b).start, el(a).start, el(title).start]).toEqual([0, 8, 1]);
  });

  it("gives copies, pastes and duplicates a group of their own", () => {
    const { s, el, title, sticker, ...x } = setup();
    x.do((ctx) => groupElements(ctx, [title, sticker]));
    const groupOf = (ids: string[]) => new Set(ids.map((id) => el(id).groupId));
    const clip = copyElements(s.state, [title, sticker]);
    const first = x.do((ctx) => pasteElements(ctx, clip, 0)).result;
    const second = x.do((ctx) => pasteElements(ctx, clip, 4)).result;
    const third = x.do((ctx) => duplicateElements(ctx, [title, sticker])).result;
    const groups = [[title, sticker], first, second, third].map(groupOf);
    for (const g of groups) expect(g.size).toBe(1);
    expect(new Set(groups.map((g) => [...g][0])).size).toBe(4);
    expect(third.map((id) => el(id).start)).toEqual([14, 15]);
    // One of them alone is not in a group.
    expect(el(x.do((ctx) => duplicateElement(ctx, ctx.draft.elements[title])).result.id).groupId).toBeUndefined();
  });

  it("keeps both halves of a split clip", () => {
    const { el, title, sticker, ...x } = setup();
    x.do((ctx) => groupElements(ctx, [title, sticker]));
    const right = x.do((ctx) => splitElement(ctx, ctx.draft.elements[title], 12)).result!.id;
    expect(el(right).groupId).toBe(el(title).groupId);
  });

  it("moves together on the picture", () => {
    const { s, el, title, sticker, ...x } = setup();
    x.do((ctx) => setKeyframe(ctx, ctx.draft.elements[sticker], { property: "x", time: 12, value: 0.2 }));
    const y = (el(title) as VideoElement).transform.y;
    x.do((ctx) => nudgeElements(ctx, [title, sticker], { x: 0.1, y: -0.1 }, 12));
    expect((el(title) as VideoElement).transform).toMatchObject({ x: 0.6, y: y - 0.1 });
    expect(el(sticker).keyframes.x).toMatchObject([{ offsetSeconds: 0, value: expect.closeTo(0.3) }]);
    s.undo();
    expect((el(title) as VideoElement).transform.y).toBe(y);
  });
});

describe("locked clips", () => {
  it("refuses changes, says how to unlock, and lets go again", () => {
    const { s, el, a, title, ...x } = setup();
    x.do((ctx) => setLocked(ctx, [a, title], true));
    const before = s.state;
    for (const edit of [
      (ctx) => trimElement(ctx, ctx.draft.elements[a], "right", 1),
      (ctx) => deleteElements(ctx, [title]),
      (ctx) => moveElement(ctx, ctx.draft.elements[title], { start: 3 }),
      (ctx) => moveElements(ctx, [title], 1),
      (ctx) => setOpacity(ctx, ctx.draft.elements[title], 0.5),
      // An edit that forgets to look is stopped as well.
      (ctx) => void (ctx.draft.elements[title].name = "Other"),
      (ctx) => void delete ctx.draft.elements[title],
    ] as Parameters<typeof x.do>[0][]) expect(() => x.do(edit)).toThrow(/locked.*unlock/is);
    expect(s.state).toBe(before);
    x.do((ctx) => setLocked(ctx, [title], false));
    x.do((ctx) => deleteElements(ctx, [title]));
    expect(el(title)).toBeUndefined();
  });

  it("stay in place when other clips ripple", () => {
    const { s, el, a, b, title, sticker, ...x } = setup();
    x.do((ctx) => setRippleTiers(ctx, { tier2RippleEnabled: true }));
    x.do((ctx) => setLocked(ctx, [title], true));
    const locked = el(title);
    x.do((ctx) => trimElement(ctx, ctx.draft.elements[a], "right", 4));
    expect([el(b).start, el(sticker).start]).toEqual([6, 8]);
    expect(el(title)).toMatchObject({ start: locked.start, duration: locked.duration });
    // A title that lands on it makes way.
    const other = x.do((ctx) => addText(ctx, { text: "Two", start: 0, duration: 2 }).id).result;
    x.do((ctx) => { ctx.draft.elements[other].trackId = ""; const lane = ctx.draft.tracks.find((t) => t.id === locked.trackId)!; for (const t of ctx.draft.tracks) t.elementIds = t.elementIds.filter((id) => id !== other); lane.elementIds.push(other); Object.assign(ctx.draft.elements[other], { trackId: lane.id, start: 11.5 }); });
    expect(el(title).trackId).toBe(locked.trackId);
    expect(el(other).trackId).not.toBe(locked.trackId);
    expect(s.state.tracks.find((t) => t.id === el(other).trackId)).toBeDefined();
  });

  it("slides along the main track but keeps its content, and copies are free", () => {
    const { el, a, b, ...x } = setup();
    x.do((ctx) => setLocked(ctx, [b], true));
    x.do((ctx) => trimElement(ctx, ctx.draft.elements[a], "right", 4));
    expect(el(b)).toMatchObject({ start: 6, duration: 8, locked: true });
    const copy = x.do((ctx) => duplicateElements(ctx, [b])).result[0];
    expect(el(copy).locked).toBeUndefined();
  });
});

describe("link switches", () => {
  const cases = [
    { tier1RippleEnabled: true, linkAudioEnabled: true, moved: ["title", "sfx", "music"] },
    { tier1RippleEnabled: true, linkAudioEnabled: false, moved: ["title", "sfx"] },
    { tier1RippleEnabled: false, linkAudioEnabled: true, moved: ["music"] },
    { tier1RippleEnabled: false, linkAudioEnabled: false, moved: [] },
  ];
  it.each(cases)("moves $moved with their clip", ({ moved, ...tiers }) => {
    const x = setup();
    x.do((ctx) => setRippleTiers(ctx, tiers));
    const start = { title: 11, sfx: 11, music: 12 };
    x.do((ctx) => trimElement(ctx, ctx.draft.elements[x.a], "right", 4));
    for (const k of ["title", "sfx", "music"] as const) expect(x.el(x[k]).start, k).toBe(start[k] - (moved.includes(k) ? 4 : 0));
  });
});

describe("align", () => {
  /** Where the four sides of an element are, in parts of the picture. */
  const align = (x: ReturnType<typeof setup>, id: string, edge: Parameters<typeof alignElements>[2], text?: { left: number; top: number; right: number; bottom: number }) => {
    const { canvas, boxes, text: layers } = elementBoxes(x.s.state, [id], 12);
    if (text) expect(layers.map((l) => l.elementId)).toEqual([id]);
    x.do((ctx) => alignElements(ctx, [id], edge, { ...boxes, ...(text && { [id]: text }) }, canvas, 12));
    const { transform } = x.el(id) as VideoElement;
    return { x: transform.x * canvas.width, y: transform.y * canvas.height, canvas };
  };

  it("uses the size of a turned sticker", () => {
    const x = setup();
    x.do((ctx) => Object.assign((ctx.draft.elements[x.sticker] as VideoElement).transform, { scale: 0.2, rotationDegrees: 45 }));
    // A square of 216 pixels on its corner reaches 152.7 pixels from its middle.
    const reach = (216 * Math.SQRT2) / 2;
    expect(align(x, x.sticker, "left").x).toBeCloseTo(reach);
    expect(align(x, x.sticker, "bottom").y).toBeCloseTo(1920 - reach);
    expect(align(x, x.sticker, "center").x).toBeCloseTo(540);
    expect(align(x, x.sticker, "middle").y).toBeCloseTo(960);
  });

  it("uses what is left of a cropped clip", () => {
    const x = setup();
    const id = x.do((ctx) => addMediaToTimeline(ctx, ctx.draft.media.med_a, { start: 12, asOverlay: true, durationSeconds: 2 }).id).result;
    x.do((ctx) => {
      setCrop(ctx, ctx.draft.elements[id], { left: 0.25, right: 0.25, top: 0, bottom: 0 });
      Object.assign((ctx.draft.elements[id] as VideoElement).transform, { scale: 0.5, fit: "contain" });
    });
    const layer = evaluateScene(x.s.state, 12.5, { width: 1080, height: 1920 }).layers.find((l) => "elementId" in l && l.elementId === id) as { width: number; height: number };
    expect(align(x, id, "right").x).toBeCloseTo(1080 - layer.width / 2);
    expect(align(x, id, "top").y).toBeCloseTo(layer.height / 2);
  });

  it("uses the measured letters of a title, also when its box is not in the middle", () => {
    const x = setup();
    const box = { left: -200, right: 260, top: -50, bottom: 50 };
    expect(align(x, x.title, "left", box).x).toBeCloseTo(200);
    expect(align(x, x.title, "right", box).x).toBeCloseTo(820);
    expect(align(x, x.title, "center", box).x).toBeCloseTo(510);
  });

  it("ignores what an animation does for a moment, and writes a keyframe where the place is animated", () => {
    const x = setup();
    x.do((ctx) => setCanvas(ctx, { aspectRatio: "1:1" }));
    x.do((ctx) => setKeyframe(ctx, ctx.draft.elements[x.sticker], { property: "x", time: 13, value: 0.9 }));
    align(x, x.sticker, "center");
    expect(x.el(x.sticker).keyframes.x).toMatchObject([{ offsetSeconds: 0, value: 0.5 }, { value: 0.9 }]);
  });
});

describe("smooth slow motion", () => {
  const video = (x: ReturnType<typeof setup>) => x.el(x.b) as VideoElement;
  const layer = (x: ReturnType<typeof setup>, t: number) => evaluateScene(x.s.state, t, { width: 360, height: 640 }).layers.find((l) => "elementId" in l && l.elementId === x.b) as { mediaId: string; sourceSeconds: number };

  it("is needed for the slow part only", () => {
    const x = setup();
    expect(smoothNeeds(x.s.state, video(x))).toBeNull();
    x.do((ctx) => setSpeed(ctx, ctx.draft.elements[x.b], 0.25));
    expect(smoothNeeds(x.s.state, video(x))).toMatchObject({ fromSourceSeconds: 0, toSourceSeconds: 8, fps: 120 });
    x.do((ctx) => setSpeedCurve(ctx, ctx.draft.elements[x.b], { points: [{ position: 0, rate: 2 }, { position: 0.5, rate: 0.5 }, { position: 1, rate: 2 }] }));
    const needs = smoothNeeds(x.s.state, video(x))!;
    expect(needs.fps).toBe(60);
    expect(needs.fromSourceSeconds).toBeCloseTo(8 / 3, 1);
    expect(needs.toSourceSeconds).toBeCloseTo(16 / 3, 1);
  });

  it("is drawn where the clip is slow, and the original everywhere else", () => {
    const x = setup();
    x.do((ctx) => setSpeed(ctx, ctx.draft.elements[x.b], 0.5));
    x.do((ctx) => setSmooth(ctx, ctx.draft.elements[x.b], { mediaId: "med_a", fromSourceSeconds: 2, toSourceSeconds: 6, fps: 60 }));
    expect(layer(x, 12)).toMatchObject({ mediaId: "med_b", sourceSeconds: 1 });
    expect(layer(x, 16)).toMatchObject({ mediaId: "med_a", sourceSeconds: 1 });
    expect(smoothFits(x.s.state, video(x))).toBe(false);
    // At normal speed the original is enough.
    x.do((ctx) => setSpeed(ctx, ctx.draft.elements[x.b], 1));
    expect(layer(x, 13)).toMatchObject({ mediaId: "med_b", sourceSeconds: 3 });
  });

  it("goes when the picture it was made from changes", () => {
    const x = setup();
    x.do((ctx) => setSmooth(ctx, ctx.draft.elements[x.b], { mediaId: "med_a", fromSourceSeconds: 0, toSourceSeconds: 8, fps: 60 }));
    x.do((ctx) => setStabilization(ctx, ctx.draft.elements[x.b], { strength: 50, mediaId: "med_a" }));
    expect(video(x).smooth).toBeUndefined();
  });
});

it("can tell whether clips inside a compound clip are locked", () => {
  const x = setup();
  x.do((ctx) => createCompound(ctx, [x.a, x.b]));
  const p = x.s.state;
  const all = allElements(p);
  expect(all.map((e) => e.id)).toEqual(expect.arrayContaining([x.a, x.b]));
  expect(all.map((e) => isLocked(p, e))).not.toContain(true);
});

it("opens a project saved before groups and links, and draws it as before", () => {
  const saved = JSON.parse(fs.readFileSync(new URL("./fixtures-data/project-v8.json", import.meta.url), "utf8")) as { project: { schemaVersion: number }; size: { width: number; height: number }; scenes: Scene[] };
  expect(saved.project.schemaVersion).toBe(8);
  const project = migrateProject(saved.project);
  // One switch used to decide for both.
  expect(project.rippleSettings).toMatchObject({ tier1RippleEnabled: false, linkAudioEnabled: false });
  for (const scene of saved.scenes) expect(JSON.parse(JSON.stringify(evaluateScene(project, scene.timeSeconds, saved.size)))).toEqual(scene);
});

it("opens a project saved before 5:4 and 2K, and draws it as before", () => {
  const saved = JSON.parse(fs.readFileSync(new URL("./fixtures-data/project-v9.json", import.meta.url), "utf8")) as { project: { schemaVersion: number }; size: { width: number; height: number }; scenes: Scene[] };
  expect(saved.project.schemaVersion).toBe(9);
  const project = migrateProject(saved.project);
  expect(project.schemaVersion).toBe(SCHEMA_VERSION);
  for (const scene of saved.scenes) expect(JSON.parse(JSON.stringify(evaluateScene(project, scene.timeSeconds, saved.size)))).toEqual(scene);
});
