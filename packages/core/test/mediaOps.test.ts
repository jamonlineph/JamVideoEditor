import { describe, expect, it } from "vitest";
import {
  addMediaToTimeline,
  purgeUnusedMedia,
  relinkMedia,
  removeMedia,
  renameElement,
  validateProject,
} from "../src/index.js";
import { makeSession } from "./fixtures.js";

describe("media and element management ops", () => {
  it("refuses to remove media that is still referenced on the timeline", () => {
    const s = makeSession();
    s.transact("add", "t", (c) => addMediaToTimeline(c, c.draft.media.med_a, {}));
    expect(() => s.transact("rm", "t", (c) => removeMedia(c, "med_a"))).toThrow(/still used/);
  });

  it("removes unused media and purges all unused assets cleanly", () => {
    const s = makeSession();
    s.transact("add", "t", (c) => addMediaToTimeline(c, c.draft.media.med_a, {}));
    const removed = s.transact("purge", "t", (c) => purgeUnusedMedia(c)).result;
    expect(removed).not.toContain("med_a");
    expect(s.state.media.med_a).toBeDefined();
    expect(removed.length).toBeGreaterThan(0);
    expect(validateProject(s.state)).toEqual([]);
    s.undo();
    for (const id of removed) expect(s.state.media[id]).toBeDefined();
  });

  it("relinks a media asset path and updates its display name", () => {
    const s = makeSession();
    s.transact("relink", "t", (c) => relinkMedia(c, "med_a", "/moved/folder/new-clip.mp4"));
    expect(s.state.media.med_a.path).toBe("/moved/folder/new-clip.mp4");
    expect(s.state.media.med_a.name).toBe("new-clip.mp4");
  });

  it("renames a clip and clears custom name when passed empty string", () => {
    const s = makeSession();
    const id = s.transact("add", "t", (c) => addMediaToTimeline(c, c.draft.media.med_a, {}).id).result;
    s.transact("ren", "t", (c) => renameElement(c, id, "Opening shot"));
    expect(s.state.elements[id].name).toBe("Opening shot");
    s.transact("clr", "t", (c) => renameElement(c, id, "   "));
    expect(s.state.elements[id].name).toBeUndefined();
  });
});
