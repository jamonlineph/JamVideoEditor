import { describe, expect, it } from "vitest";
import { addCaptions, addText, evaluateScene, migrateProject, pieceOrder, pieceState, setTextAnimation, setTextStyle, type TextLayer, type TextMotion, type TextStyle } from "../src/index.js";
import { makeSession } from "./fixtures.js";

const motion = (extra: Partial<TextMotion> & Pick<TextMotion, "localSeconds">): TextMotion => ({
  recipe: { unit: "letter", share: 0.5, envelopes: [{ target: "y", from: 1, to: 0, easing: "linear" }] },
  slot: "in",
  seconds: 1,
  durationSeconds: 4,
  ...extra,
});

describe("text in pieces", () => {
  it("puts every piece in the queue once, the same way every time", () => {
    expect(pieceOrder("backward", 3)).toEqual([2, 1, 0]);
    expect(pieceOrder("center", 5)).toEqual([3, 1, 0, 2, 4]);
    const shuffled = pieceOrder("random", 30);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(pieceOrder("forward", 30));
    expect(shuffled).not.toEqual(pieceOrder("forward", 30));
  });

  it("starts pieces one after the other and has all of them in place at the end", () => {
    const at = (localSeconds: number) => [0, 1, 2].map((i) => pieceState([motion({ localSeconds })], i, 3).y);
    expect(at(0)).toEqual([1, 1, 1]);
    expect(at(0.5)).toEqual([0, 0.5, 1]);
    expect(at(1)).toEqual([0, 0, 0]);
  });

  it("leaves with the end of the title, loops with a lag, and waits for a spoken word", () => {
    const out = { recipe: { unit: "letter", share: 0.5, envelopes: [{ target: "opacity", from: 1, to: 0, easing: "linear" }] }, slot: "out" } as const;
    expect([0, 1].map((i) => pieceState([motion({ ...out, localSeconds: 3.5 })], i, 2).opacity)).toEqual([0, 1]);
    expect(pieceState([motion({ ...out, localSeconds: 4 })], 1, 2).opacity).toBe(0);
    const wave = motion({ localSeconds: 0.5, slot: "loop", recipe: { unit: "letter", lag: 0.5, envelopes: [{ target: "y", from: 0, to: 1 }] } });
    expect([0, 1, 2].map((i) => pieceState([wave], i, 3).y)).toEqual([1, 0, 1]);
    expect(pieceState([motion({ localSeconds: 1.5 })], 0, 1, 1).y).toBe(0.5);
  });

  it("is only in the scene while it moves", () => {
    const s = makeSession();
    s.transact("t", "t", (c) => setTextAnimation(c, addText(c, { text: "Hi", start: 0, duration: 3 }).id, { in: { id: "pass.letters_rise", durationSeconds: 1 } }));
    const at = (t: number) => evaluateScene(s.state, t, { width: 360, height: 640 }).layers[0] as TextLayer;
    expect(at(0.5).motions).toHaveLength(1);
    expect(at(0.5).opacity).toBe(1);
    expect(at(1.5)).not.toHaveProperty("motions");
  });
});

describe("richer text styles", () => {
  const rich: Partial<TextStyle> = { gradient: { colors: ["#FF0000", "#0000FF"], angle: 45 }, texture: { type: "metal", amount: 50 }, letterTilt: 10 };

  it("adds them to titles, takes them off with null and saves them", () => {
    const s = makeSession();
    const id = s.transact("t", "t", (c) => addText(c, { text: "Hi", start: 0, duration: 3 }).id).result;
    const style = () => (s.state.elements[id] as { style: TextStyle }).style;
    s.transact("t", "t", (c) => setTextStyle(c, id, rich));
    expect(style()).toMatchObject(rich);
    expect(migrateProject(JSON.parse(JSON.stringify(s.state)))).toEqual(s.state);
    s.transact("t", "t", (c) => setTextStyle(c, id, { gradient: null, letterTilt: null }));
    expect(style()).not.toHaveProperty("gradient");
    expect(style()).toMatchObject({ texture: rich.texture });
    expect(() => s.transact("t", "t", (c) => setTextStyle(c, id, { gradient: { colors: ["#FF0000"], angle: 0 } }))).toThrow();
  });

  it("works on captions, where null hides what the caption style has", () => {
    const s = makeSession();
    const id = s.transact("t", "t", (c) => addCaptions(c, [{ start: 0, end: 2, words: [{ text: "Hi", start: 0, end: 2 }] }], { styleId: "bold", highlightColor: "#FFFFFF" })[0].id).result;
    s.transact("t", "t", (c) => setTextStyle(c, id, rich));
    const style = () => (evaluateScene(s.state, 1, { width: 360, height: 640 }).layers[0] as TextLayer).style;
    expect(style()).toMatchObject(rich);
    s.transact("t", "t", (c) => setTextStyle(c, id, { texture: null }));
    expect(style().texture).toBeNull();
  });
});
