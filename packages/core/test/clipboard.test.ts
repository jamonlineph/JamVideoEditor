import { describe, expect, it } from "vitest";
import { addMediaToTimeline, addTransition, copyElements, pasteElements } from "../src/index.js";
import { makeSession } from "./fixtures.js";

describe("clipboard", () => {
  it("pastes main clips as a run and keeps overlay spacing", () => {
    const s = makeSession();
    const ids: string[] = [];
    s.transact("add", "t", (c) => {
      ids.push(addMediaToTimeline(c, c.draft.media.med_a, {}).id);
      ids.push(addMediaToTimeline(c, c.draft.media.med_b, {}).id);
      addTransition(c, { fromElementId: ids[0], type: "crossfade", durationSeconds: 0.5 });
      ids.push(addMediaToTimeline(c, c.draft.media.med_music, { start: 2 }).id);
    });
    const clip = copyElements(s.state, ids);
    expect(clip.items.map((i) => i.main)).toEqual([true, true, false]);
    expect(clip.transitions).toHaveLength(1);
    const res = s.transact("paste", "t", (c) => pasteElements(c, clip, 18));
    const [a, b, music] = res.result;
    const main = s.state.tracks[0].elementIds;
    expect(main).toEqual([ids[0], ids[1], a, b]);
    expect(s.state.elements[a].start).toBeCloseTo(18);
    expect(s.state.elements[music].start).toBeCloseTo(20);
    expect(s.state.transitions.filter((t) => t.fromElementId === a && t.toElementId === b)).toHaveLength(1);
  });

  it("brings media along into another project", () => {
    const src = makeSession();
    let id = "";
    src.transact("add", "t", (c) => {
      id = addMediaToTimeline(c, c.draft.media.med_img, {}).id;
    });
    const clip = copyElements(src.state, [id]);
    const dst = makeSession((p) => {
      p.media = {};
    });
    const res = dst.transact("paste", "t", (c) => pasteElements(c, clip, 0));
    expect(dst.state.media.med_img).toBeDefined();
    expect(dst.state.tracks[0].elementIds).toEqual(res.result);
  });

  it("refuses an empty copy", () => {
    expect(() => copyElements(makeSession().state, [])).toThrow(/Nothing to copy/);
  });
});
