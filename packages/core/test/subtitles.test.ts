import { describe, expect, it } from "vitest";
import { addCaptions, formatSubtitles, parseSubtitles, subtitleCues, wrapLines } from "../src/index.js";
import { makeSession } from "./fixtures.js";

function withCaptions(segments: { start: number; end: number; text: string }[]) {
  const session = makeSession();
  session.transact("captions", "t", (c) =>
    addCaptions(
      c,
      segments.map((s) => {
        const words = s.text.split(" ");
        const step = (s.end - s.start) / words.length;
        return { start: s.start, end: s.end, words: words.map((w, i) => ({ text: w, start: s.start + i * step, end: s.start + (i + 1) * step })) };
      }),
      { styleId: "classic", highlightColor: "#FFD84D" },
    ),
  );
  return session;
}

describe("subtitle export", () => {
  it("writes SRT and VTT in timeline order", () => {
    const s = withCaptions([
      { start: 3.5, end: 5, text: "second line" },
      { start: 0.25, end: 2, text: "Hello there ," },
    ]);
    const cues = subtitleCues(s.state);
    expect(cues.map((c) => c.lines[0])).toEqual(["Hello there,", "second line"]);
    expect(formatSubtitles(cues, "srt")).toBe("1\n00:00:00,250 --> 00:00:02,000\nHello there,\n\n2\n00:00:03,500 --> 00:00:05,000\nsecond line\n");
    expect(formatSubtitles(cues, "vtt")).toBe("WEBVTT\n\n00:00:00.250 --> 00:00:02.000\nHello there,\n\n00:00:03.500 --> 00:00:05.000\nsecond line\n");
  });

  it("clips and shifts cues to an export range", () => {
    const s = withCaptions([
      { start: 0, end: 2, text: "before" },
      { start: 9, end: 12, text: "across" },
    ]);
    const cues = subtitleCues(s.state, { from: 10, to: 20 });
    expect(cues).toEqual([{ start: 0, end: 2, lines: ["across"] }]);
  });

  it("leaves out captions on hidden tracks", () => {
    const s = withCaptions([{ start: 0, end: 1, text: "secret" }]);
    const trackId = Object.values(s.state.elements)[0].trackId;
    s.transact("hide", "t", (c) => {
      c.draft.tracks.find((t) => t.id === trackId)!.hidden = true;
    });
    expect(subtitleCues(s.state)).toEqual([]);
  });

  it("wraps long cues onto two balanced lines", () => {
    const lines = wrapLines("This caption is far too long to fit on a single subtitle line");
    expect(lines).toHaveLength(2);
    expect(Math.abs(lines[0].length - lines[1].length)).toBeLessThan(12);
  });

  it("reads SRT and VTT back, including hours and styling tags", () => {
    const srt = "1\r\n00:00:01,000 --> 00:00:03,000\r\n<i>Hello</i> world\r\n\r\n2\r\n01:00:00,500 --> 01:00:01,500\r\nLater\r\n";
    const parsed = parseSubtitles(srt);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ start: 1, end: 3 });
    expect(parsed[0].words.map((w) => w.text)).toEqual(["Hello", "world"]);
    expect(parsed[0].words[1].start).toBeCloseTo(2);
    expect(parsed[1].start).toBeCloseTo(3600.5);
    const vtt = "WEBVTT\n\nNOTE comment\n\ncue-1\n00:02.000 --> 00:04.000 align:start\n{\\an8}Top text\n";
    expect(parseSubtitles(vtt, 10)).toEqual([{ start: 12, end: 14, words: [{ text: "Top", start: 12, end: 13 }, { text: "text", start: 13, end: 14 }] }]);
  });

  it("round-trips through SRT", () => {
    const s = withCaptions([{ start: 1.2, end: 2.8, text: "round trip" }]);
    const back = parseSubtitles(formatSubtitles(subtitleCues(s.state), "srt"));
    expect(back[0]).toMatchObject({ start: 1.2, end: 2.8 });
  });
});
