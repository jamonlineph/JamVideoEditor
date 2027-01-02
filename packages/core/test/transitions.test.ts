import { describe, expect, it } from "vitest";
import { RENDER_SUPPORT, addMediaToTimeline, addTransition, dragTransitionLimit, effectEase, evaluateScene, listCatalog, mainTrack, type EffectEasing, type TransitionLayer } from "../src/index.js";
import { makeSession } from "./fixtures.js";

describe("transition settings", () => {
  function setup() {
    const s = makeSession();
    const from = s.transact("add", "t", (c) => {
      const a = addMediaToTimeline(c, c.draft.media.med_img, { durationSeconds: 3 });
      addMediaToTimeline(c, c.draft.media.med_img, { durationSeconds: 3 });
      return a.id;
    }).result;
    const add = (opts: Omit<Parameters<typeof addTransition>[1], "fromElementId" | "durationSeconds">) => s.transact("tr", "t", (c) => addTransition(c, { fromElementId: from, durationSeconds: 1, ...opts })).result!;
    const layer = () => evaluateScene(s.state, 3, { width: 360, height: 640 }).layers[0] as TransitionLayer;
    return { s, add, layer };
  }

  it("keeps the other settings when one changes, and drops them with another type", () => {
    const { add, layer } = setup();
    expect(add({ type: "wipe_left" })).not.toHaveProperty("params");
    expect(add({ type: "wipe_left", params: { angle: 45 }, easing: "spring" })).toMatchObject({ params: { angle: 45 }, easing: "spring" });
    expect(add({ type: "wipe_left", params: { softness: 500 } })).toMatchObject({ params: { angle: 45, softness: 100 }, easing: "spring" });
    expect(layer()).toMatchObject({ type: "wipe_left", params: { angle: 45, softness: 100 }, easing: "spring" });
    expect(add({ type: "wipe_left", easing: null })).not.toHaveProperty("easing");
    expect(add({ type: "dissolve" })).not.toHaveProperty("params");
  });

  it("refuses settings a transition does not have", () => {
    const { add } = setup();
    expect(() => add({ type: "dissolve", params: { angle: 45 } })).toThrow(/no setting "angle"/);
  });

  it("lists the settings in the catalog", () => {
    expect(listCatalog("transitions", { query: "wipe" }).items[0]).toMatchObject({ id: "wipe_left", settings: [{ name: "angle", default: 180 }, { name: "softness" }] });
  });

  it("finds the Edits zoom and slide transitions by name, and each one starts and ends still", () => {
    const names = { "Zoom bounce": "zoom_bounce", "In and out": "in_and_out", "Zoom shake": "zoom_shake", "Zoom ripple": "zoom_ripple", "Slide up": "smooth_slide_up", "Slide down": "smooth_slide_down", "Slide left": "smooth_slide_left", "Slide right": "smooth_slide_right", "Slide bounce": "slide_bounce", "Pan left": "pan_left", "Pan right": "pan_right", "Pan up": "pan_up", "Pan down": "pan_down" };
    for (const [query, id] of Object.entries(names)) {
      const item = listCatalog("transitions", { query, includeData: true }).items.find((i) => i.id === id);
      expect(item, query).toBeDefined();
      const { easing } = item!.data as { easing: EffectEasing };
      expect([effectEase(easing, 0), effectEase(easing, 1)], id).toEqual([0, 1]);
    }
  });

  it("stops a drag at the spare footage, or at the shorter clip when there is none", () => {
    const s = makeSession();
    const video = Object.values(s.state.media).find((m) => m.kind === "video")!;
    const total = video.durationSourceSeconds!;
    s.transact("add", "t", (c) => {
      addMediaToTimeline(c, c.draft.media[video.id], { sourceInSourceSeconds: 0, sourceDurationSourceSeconds: total - 0.4 });
      addMediaToTimeline(c, c.draft.media[video.id], { sourceInSourceSeconds: 1, sourceDurationSourceSeconds: total - 1 });
      addMediaToTimeline(c, c.draft.media[video.id], {});
    });
    const [a, b, d] = mainTrack(s.state).elementIds.map((id) => s.state.elements[id]);
    expect(dragTransitionLimit(s.state, a, b, 0.5)).toBeCloseTo(0.8);
    expect(dragTransitionLimit(s.state, a, b, 1.5)).toBeCloseTo(1.5);
    expect(dragTransitionLimit(s.state, b, d, 0.5)).toBeCloseTo(Math.min(5, b.duration, d.duration));
  });

  it("names every transition the catalog offers in RENDER_SUPPORT", () => {
    expect([...RENDER_SUPPORT.transitions].sort()).toEqual(listCatalog("transitions", { limit: 500 }).items.map((i) => i.id).filter((id) => id !== "none").sort());
  });
});
