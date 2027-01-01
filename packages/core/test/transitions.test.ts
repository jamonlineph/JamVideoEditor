import { describe, expect, it } from "vitest";
import { addMediaToTimeline, addTransition, evaluateScene, listCatalog, type TransitionLayer } from "../src/index.js";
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
});
