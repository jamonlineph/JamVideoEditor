import { describe, expect, it } from "vitest";
import {
  CAPTION_STYLES,
  EditContext,
  ProjectSchema,
  TEXT_ANIMATIONS,
  TEXT_PRESETS,
  addCaptions,
  addText,
  autoHighlightCaptions,
  createProject,
  evaluateTextAnimation,
  finalize,
  sequentialIds,
  setTextAnimation,
  setTextStyle,
  snapshotMain,
  type CaptionElement,
} from "../src/index.js";

describe("phase 4: pro text, mask-reveal, viral presets, auto-highlight captions", () => {
  it("expands text presets, caption styles, and text animations", () => {
    expect(TEXT_PRESETS.length).toBe(50);
    expect(CAPTION_STYLES.length).toBe(48);
    expect(TEXT_ANIMATIONS.length).toBeGreaterThanOrEqual(36);
    expect(TEXT_PRESETS.some((p) => p.id === "vaporwave_chrome" && p.data.style.fillGradientTo)).toBe(true);
    expect(TEXT_ANIMATIONS.some((a) => a.id === "mask_reveal_up")).toBe(true);
  });

  it("supports gradient fill, curved text, and mask-reveal animation", () => {
    const ids = sequentialIds();
    const project = createProject({ id: ids("prj"), name: "Phase 4", ids, now: 1 });
    const ctx = new EditContext(project, ids, 1);
    const before = snapshotMain(project);
    const title = addText(ctx, { text: "VIRAL TITLE", start: 0, duration: 3, presetId: "sunset_gradient" });
    setTextStyle(ctx, title.id, { fillGradientTo: "#FFCA3A", curveAmount: 0.45 });
    setTextAnimation(ctx, title.id, { in: { id: "mask_reveal_up", durationSeconds: 0.5 }, loop: { id: "wave", durationSeconds: 1 } });
    finalize(ctx, before);
    ProjectSchema.parse(project);

    const midIn = evaluateTextAnimation(title, 0.25);
    expect(midIn.revealMask?.side).toBe("up");
    expect(midIn.revealMask?.progress).toBeGreaterThan(0.5);
    expect(title.style.fillGradientTo).toBe("#FFCA3A");
    expect(title.style.curveAmount).toBe(0.45);
  });

  it("auto-highlights keywords and appends matching creator emojis", () => {
    const ids = sequentialIds();
    const project = createProject({ id: ids("prj"), name: "Cap Test", ids, now: 1 });
    const ctx = new EditContext(project, ids, 1);
    const before = snapshotMain(project);
    const [cap] = addCaptions(
      ctx,
      [
        {
          start: 0,
          end: 2,
          words: [
            { text: "the", start: 0, end: 0.4 },
            { text: "secret", start: 0.4, end: 0.9 },
            { text: "to", start: 0.9, end: 1.1 },
            { text: "3x", start: 1.1, end: 1.5 },
            { text: "growth", start: 1.5, end: 2.0 },
          ],
        },
      ],
      { styleId: "hormozi", highlightColor: "#FFE14D" },
    );
    const res = autoHighlightCaptions(ctx, [cap.id], { appendEmojis: true });
    finalize(ctx, before);
    ProjectSchema.parse(project);

    const updated = project.elements[cap.id] as CaptionElement;
    expect(res.highlightedWords).toBe(3); // secret, 3x, growth
    expect(res.emojisAdded).toBe(2); // secret + growth
    expect(updated.words[0].highlighted).toBe(false);
    expect(updated.words[1].highlighted).toBe(true);
    expect(updated.words[1].text).toContain("🤫");
    expect(updated.words[3].highlighted).toBe(true);
    expect(updated.words[4].text).toContain("📈");
  });
});
