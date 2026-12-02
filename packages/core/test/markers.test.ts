import { describe, expect, it } from "vitest";
import { addMarker, addMediaToTimeline, chapterText, chapterTimestamp, removeMarker, snapTargets, updateMarker } from "../src/index.js";
import { makeSession } from "./fixtures.js";

describe("markers", () => {
  it("adds, updates, sorts and removes markers", () => {
    const s = makeSession();
    const b = s.transact("add", "t", (c) => addMarker(c, { timeSeconds: 5, name: "Hook" })).result;
    const a = s.transact("add", "t", (c) => addMarker(c, { timeSeconds: 1 })).result;
    expect(s.state.markers.map((m) => m.name)).toEqual(["Marker 2", "Hook"]);
    // Same time updates instead of duplicating.
    s.transact("again", "t", (c) => addMarker(c, { timeSeconds: 5, kind: "chapter" }));
    expect(s.state.markers).toHaveLength(2);
    expect(s.state.markers[1].kind).toBe("chapter");
    s.transact("move", "t", (c) => updateMarker(c, a.id, { timeSeconds: 9, name: "  Outro ", color: "#5fd39a" }));
    expect(s.state.markers.map((m) => m.name)).toEqual(["Hook", "Outro"]);
    expect(snapTargets(s.state)).toContain(9);
    s.transact("rm", "t", (c) => removeMarker(c, b.id));
    expect(s.state.markers.map((m) => m.id)).toEqual([a.id]);
    expect(() => s.transact("rm", "t", (c) => removeMarker(c, "mk_missing"))).toThrow(/No marker/);
  });

  it("formats YouTube chapters and warns about broken rules", () => {
    expect(chapterTimestamp(0)).toBe("0:00");
    expect(chapterTimestamp(65.9)).toBe("1:05");
    expect(chapterTimestamp(3723)).toBe("1:02:03");
    const s = makeSession();
    s.transact("clips", "t", (c) => {
      addMediaToTimeline(c, c.draft.media.med_a, {});
      addMediaToTimeline(c, c.draft.media.med_b, {});
      addMediaToTimeline(c, c.draft.media.med_a, {});
      addMediaToTimeline(c, c.draft.media.med_b, {});
    });
    expect(chapterText(s.state).warnings[0]).toMatch(/no chapter markers/);
    s.transact("ch", "t", (c) => {
      addMarker(c, { timeSeconds: 0, name: "Intro", kind: "chapter" });
      addMarker(c, { timeSeconds: 10, name: "Setup", kind: "chapter" });
      addMarker(c, { timeSeconds: 20, name: "Payoff", kind: "chapter" });
      addMarker(c, { timeSeconds: 15, name: "just a note" });
    });
    const ok = chapterText(s.state);
    expect(ok.text).toBe("0:00 Intro\n0:10 Setup\n0:20 Payoff");
    expect(ok.warnings).toEqual([]);
    s.transact("short", "t", (c) => updateMarker(c, s.state.markers[0].id, { timeSeconds: 4 }));
    const bad = chapterText(s.state);
    expect(bad.warnings.join(" ")).toMatch(/0:00/);
    expect(bad.warnings.join(" ")).toMatch(/at least 10 s/);
  });
});
