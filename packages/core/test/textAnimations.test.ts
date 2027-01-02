import { describe, expect, it } from "vitest";
import {
  CAPTION_STYLES, TEXT_ANIMATIONS, TEXT_PRESETS, TEXT_RECIPES, addCaptions, addText, applyTextPreset, captionsToTitles, editText, evaluateScene, getCatalogItem, migrateProject, pieceState, setTextAnimation, splitElement, trimElement, FONTS,
  type CaptionLayer, type TextElement, type TextLayer,
} from "../src/index.js";
import { makeSession } from "./fixtures.js";

const SIZE = { width: 360, height: 640 };
function title(animation: TextElement["animation"], text = "One two three four") {
  const s = makeSession();
  const id = s.transact("t", "t", (c) => {
    const el = addText(c, { text, start: 0, duration: 4 });
    setTextAnimation(c, el.id, animation);
    return el.id;
  }).result;
  return { s, id, at: (time: number) => evaluateScene(s.state, time, SIZE).layers[0] as TextLayer, el: () => s.state.elements[id] as TextElement };
}
const still = () => title({}).at(1);

describe("text animations", () => {
  const moving = TEXT_ANIMATIONS.filter((a) => a.data.slot !== "loop");

  it.each(moving.map((a) => [a.id, a] as const))("%s starts or ends at rest, and does something in between", (id, a) => {
    const { slot } = a.data;
    const { at } = title({ [slot]: { id, durationSeconds: 2 } });
    // Word animations stay on the last word, and a blur keeps its spare edge.
    const { focus, blurPadPx, ...rest } = at(slot === "in" ? 2.5 : 1.5);
    const { blurPadPx: none, ...plain } = still();
    void [focus, blurPadPx, none];
    expect(rest).toEqual(plain);
    // Comes back to rest without a jump: a hair before, every value is nearly there.
    const near = at(slot === "in" ? 1.9999 : 2.0001);
    // Snap sits a touch too far for its last two frames, on purpose.
    expect(Math.abs(near.cx - SIZE.width / 2)).toBeLessThan(SIZE.width * (id === "snap" ? 0.02 : 0.002));
    expect(near.opacity).toBeGreaterThan(0.95);
    expect(near.stretch?.x ?? 1).toBeCloseTo(1, 0);
    for (const [i, count] of [[0, 4], [3, 4]]) {
      const p = near.motions ? pieceState(near.motions, i, count) : { opacity: 1, x: 0, y: 0, scaleX: 1 };
      expect([p.opacity, p.x, p.y, p.scaleX].map((v) => Math.round(v * 20) / 20 + 0), `piece ${i}`).toEqual([1, 0, 0, 1]);
    }
    expect([0.3, 0.8, 1.2].some((t) => JSON.stringify(at(slot === "in" ? t : 2 + t)) !== JSON.stringify(still()))).toBe(true);
  });

  it("leaves nothing on screen at the very end of every way out", () => {
    for (const a of moving.filter((x) => x.data.slot === "out")) {
      const layer = title({ out: { id: a.id, durationSeconds: 1 } }).at(3.9999);
      const pieces = layer.motions ? [0, 1, 2].map((i) => pieceState(layer.motions!, i, 3).opacity) : [1];
      const off = Math.abs(layer.cx / SIZE.width - 0.5) > 1.4 || Math.abs(layer.cy / SIZE.height - 0.5) > 1.4;
      expect(off || layer.opacity < 0.1 || (layer.stretch?.x ?? 1) < 0.05 || Math.max(...pieces) < 0.05, a.id).toBe(true);
    }
  });

  it("takes as long as it is told to", () => {
    const { at } = title({ in: { id: "stamp", durationSeconds: 3 } });
    expect(at(1).stretch!.x).toBeGreaterThan(1.5);
    expect(at(3)).toEqual(still());
  });

  it("gives every loop something that changes, the same way each time", () => {
    for (const a of TEXT_ANIMATIONS.filter((x) => x.data.slot === "loop")) {
      const see = () => [0.1, 0.35, 0.6].map((t) => {
        const l = title({ loop: { id: a.id, durationSeconds: 1 } }).at(t);
        return JSON.stringify([l.cx, l.cy, l.fontPx, l.rotationDegrees, l.opacity, l.stretch, l.tint, l.glitch, l.motions && pieceState(l.motions, 1, 5)]);
      });
      expect(new Set(see()).size, a.id).toBeGreaterThan(1);
      expect(see()).toEqual(see());
    }
  });

  it("goes the way it is pointed", () => {
    const up = title({ out: { id: "slide_out", durationSeconds: 1, params: { angle: -90 } } }).at(3.9);
    expect(up.cy).toBeLessThan(0);
    expect(title({ out: { id: "slide_out", durationSeconds: 1 } }).at(3.9).cy).toBeGreaterThan(SIZE.height);
  });
});

describe("word by word", () => {
  it("spreads the words evenly over a title, and stays on the last", () => {
    const { at } = title({ in: { id: "word_highlight", durationSeconds: 2 } });
    expect([0, 0.6, 1.1, 1.9, 3.5].map((t) => at(t).focus!.word)).toEqual([0, 1, 2, 3, 3]);
  });

  it("fills a word from the left, slides its box, and uses the color that was chosen", () => {
    expect(title({ in: { id: "karaoke", durationSeconds: 2 } }).at(0.25).focus).toMatchObject({ mode: "karaoke", word: 0, progress: 0.5 });
    const box = title({ in: { id: "highlight_box", durationSeconds: 2, params: { color: "#00FF00" } } });
    expect(box.at(0.57).focus).toMatchObject({ word: 1, progress: 0.5, color: "#00FF00" });
    expect(box.at(0.9).focus!.progress).toBe(1);
  });

  const captioned = (styleId = "karaoke") => {
    const s = makeSession();
    const ids = s.transact("t", "t", (c) => addCaptions(c, [{ start: 1, end: 4, words: [{ text: "Hey", start: 1, end: 1.2 }, { text: "you", start: 1.2, end: 1.5 }, { text: "there", start: 3, end: 4 }] }], { styleId, highlightColor: "#4BFF7A" }).map((e) => e.id)).result;
    const id = s.transact("t", "t", (c) => captionsToTitles(c, ids)[0].id).result;
    return { s, id, el: () => s.state.elements[id] as TextElement, at: (t: number, which = id) => evaluateScene(s.state, t, SIZE).layers.find((l) => "elementId" in l && l.elementId === which) as TextLayer };
  };

  it("follows the spoken words when the title came from a caption", () => {
    const { s, id, el, at } = captioned();
    expect(Object.values(s.state.elements)).toHaveLength(1);
    expect(el()).toMatchObject({ type: "text", text: "Hey you there", start: 1, duration: 3, wordTimes: [0, 0.2, 2], animation: { in: { id: "karaoke", params: { color: "#4BFF7A" } } } });
    expect([1.1, 1.3, 2.9, 3.1].map((t) => at(t).focus!.word)).toEqual([0, 1, 1, 2]);
    s.transact("t", "t", (c) => setTextAnimation(c, id, { in: { id: "headline", durationSeconds: 1 } }));
    const shown = (t: number) => pieceState(at(t).motions!, 2, 3).opacity;
    expect([shown(2.9), shown(3.29)].map((v) => Math.round(v))).toEqual([0, 1]);
    expect(migrateProject(JSON.parse(JSON.stringify(s.state)))).toEqual(s.state);
  });

  it("keeps following them after a cut or a trim, and forgets them when the words change", () => {
    const { s, id, el, at } = captioned();
    const right = s.transact("t", "t", (c) => splitElement(c, c.draft.elements[id], 2.5)!.id).result;
    expect([2.9, 3.1].map((t) => at(t, right).focus!.word)).toEqual([1, 2]);
    s.transact("t", "t", (c) => void trimElement(c, c.draft.elements[id], "left", 0.5));
    expect(el().wordTimes![0]).toBeLessThan(0);
    s.transact("t", "t", (c) => editText(c, id, "Hello you there"));
    expect(el().wordTimes).toBeDefined();
    s.transact("t", "t", (c) => editText(c, id, "Hello"));
    expect(el().wordTimes).toBeUndefined();
  });

  it("turns every caption style into a title that can be saved", () => {
    for (const style of CAPTION_STYLES) {
      const { s } = captioned(style.id);
      expect(() => migrateProject(JSON.parse(JSON.stringify(s.state))), style.id).not.toThrow();
    }
  });
});

describe("text presets with an animation", () => {
  it("brings the animation and lean, and takes them along when another preset follows", () => {
    const s = makeSession();
    const id = s.transact("t", "t", (c) => addText(c, { text: "Hi", start: 0, duration: 3, presetId: "hot_take" }).id).result;
    const el = () => s.state.elements[id] as TextElement;
    expect(el()).toMatchObject({ animation: { in: { id: "snap" } }, transform: { rotationDegrees: -5 } });
    s.transact("t", "t", (c) => applyTextPreset(c, id, "classic", { replaceStyle: true }));
    expect(el()).toMatchObject({ presetId: "classic", animation: {}, transform: { rotationDegrees: 0 } });
    // What a person chose stays.
    s.transact("t", "t", (c) => applyTextPreset(c, id, "hot_take"));
    s.transact("t", "t", (c) => setTextAnimation(c, id, { in: { id: "stamp", durationSeconds: 1 } }));
    s.transact("t", "t", (c) => applyTextPreset(c, id, "classic"));
    expect(el().animation.in!.id).toBe("stamp");
    s.undo();
    expect(el().presetId).toBe("hot_take");
  });

  it("uses fonts that are inside the app, and animations that exist", () => {
    const bundled = new Set(FONTS.filter((f) => f.data.builtIn).map((f) => f.data.family));
    for (const p of TEXT_PRESETS.filter((x) => ["Bold", "Clean", "Playful", "Mood", "Seasonal", "Promo"].includes(x.category))) {
      expect(bundled, p.id).toContain(p.data.style.fontFamily);
      for (const [slot, ref] of Object.entries(p.data.animation ?? {})) expect((getCatalogItem("textAnimations", ref!.id).data as { slot: string }).slot, p.id).toBe(slot);
    }
    for (const c of CAPTION_STYLES.slice(39)) expect(bundled, c.id).toContain(c.data.style.fontFamily);
  });
});

describe("caption styles", () => {
  const layer = (styleId: string, t: number, highlightColor?: string) => {
    const s = makeSession();
    const words = ["We", "like", "warm", "bread"].map((text, i) => ({ text, start: i, end: i + 1 }));
    s.transact("t", "t", (c) => addCaptions(c, [{ start: 0, end: 4, words }], { styleId, highlightColor: highlightColor ?? CAPTION_STYLES.find((x) => x.id === styleId)!.data.highlightColor }));
    return evaluateScene(s.state, t, SIZE).layers[0] as CaptionLayer;
  };

  it("shows upcoming words faintly, and in full when they are spoken", () => {
    const { motions } = layer("ghosted_fade_in", 1.5);
    expect([0, 1, 2].map((i) => +pieceState(motions!, 0, 1, i).opacity.toFixed(2))).toEqual([1, 1, 0.3]);
    expect(pieceState(layer("ghosted_fade_in_3", 1.5).motions!, 0, 1, 2).alt).toBe(1);
  });

  it("drops a style's own row of colors once a person picks one", () => {
    expect(layer("short_pop_3", 1).look!.palette).toHaveLength(4);
    expect(layer("short_pop_3", 1, "#123456").look!.palette).toBeUndefined();
  });
});

it("keeps every recipe's second look and movement within its stated reach", () => {
  for (const [id, r] of Object.entries(TEXT_RECIPES)) if (r.move) for (let t = 0; t < 2; t += 0.07) for (let i = 0; i < 8; i++) expect(Math.abs(r.move(t, i).y ?? 0), id).toBeLessThanOrEqual(r.reach!);
});
