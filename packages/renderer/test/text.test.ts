import { describe, expect, it } from "vitest";
import { letters } from "../src/textPaint.js";

describe("taking words apart", () => {
  it("keeps accents, emoji and ligatures whole", () => {
    expect(letters("Żółć")).toEqual(["Ż", "ó", "ł", "ć"]);
    expect(letters("e\u0301a")).toEqual(["e\u0301", "a"]);
    expect(letters("a👩‍👧🇵🇭b")).toEqual(["a", "👩‍👧", "🇵🇭", "b"]);
    expect(letters("office")).toEqual(["o", "ffi", "c", "e"]);
    // Spaced letters are never drawn as ligatures.
    expect(letters("off", false)).toEqual(["o", "f", "f"]);
  });

  it("leaves joined and right-to-left scripts as words", () => {
    for (const word of ["مرحبا", "नमस्ते", "שלום", "தமிழ்"]) expect(letters(word)).toEqual([word]);
    expect(letters("日本")).toEqual(["日", "本"]);
  });
});
