import { createHash } from "node:crypto";
import fs from "node:fs";
// @ts-expect-error a build script without types
import { fetchModel } from "../../../scripts/fetch-models.mjs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formatTranscript, labelWordSpeakers, speakerAt, addMediaToTimeline, type TranscriptWord } from "@jamcut/core";
import { EngineHost, clusterSpeakers, embeddingWindows, findModel, MODELS, kaldiFbank, meanNormalized, regionsFromAudio, regionsFromWords, speakerTurns, type ModelSpec } from "../src/index.js";
import { speakerFixtures, tempWorkspace } from "./media.js";

/** A random unit-ish vector near `base` (a stand-in for one speaker's embeddings). */
function near(base: Float32Array, spread: number, rng: () => number) {
  return base.map((x) => x + (rng() - 0.5) * spread);
}

function rngFrom(seed: number) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}

describe("fbank features", () => {
  it("has one 80-band row per 10 ms and puts a tone's energy in the right band", () => {
    const sr = 16000;
    const pcm = new Float32Array(sr).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 1000 * i) / sr));
    const f = kaldiFbank(pcm, sr);
    expect(f.bins).toBe(80);
    expect(f.frames).toBe(98);
    const row = Array.from(f.data.subarray(50 * 80, 51 * 80));
    const peak = row.indexOf(Math.max(...row));
    // 1 kHz on a 20 Hz..8 kHz mel scale with 80 bands sits around band 23.
    expect(peak).toBeGreaterThan(18);
    expect(peak).toBeLessThan(28);
    const cmn = meanNormalized(f, 0, f.frames);
    let mean = 0;
    for (let i = 0; i < f.frames; i++) mean += cmn[i * 80 + peak];
    expect(Math.abs(mean / f.frames)).toBeLessThan(1e-3);
  });

  it("finds speech regions between pauses", () => {
    const sr = 16000;
    const pcm = new Float32Array(sr * 5);
    for (const [a, b] of [[0.5, 1.8], [2.6, 4.2]]) for (let i = a * sr; i < b * sr; i++) pcm[i] = 0.2 * Math.sin(i * 0.3) * (1 + 0.3 * Math.sin(i * 0.001));
    const r = regionsFromAudio(pcm, sr);
    expect(r).toHaveLength(2);
    expect(r[0].start).toBeCloseTo(0.5, 1);
    expect(r[1].end).toBeCloseTo(4.2, 1);
  });
});

describe("speaker clustering", () => {
  const rng = rngFrom(3);
  const dim = 64;
  const a = new Float32Array(dim).map(() => rng() - 0.5);
  const b = new Float32Array(dim).map(() => rng() - 0.5);

  it("groups embeddings by voice and numbers speakers in order of appearance", () => {
    const vectors = [near(b, 0.2, rng), near(b, 0.2, rng), near(a, 0.2, rng), near(b, 0.2, rng), near(a, 0.2, rng), near(a, 0.2, rng)];
    expect(clusterSpeakers(vectors)).toEqual([1, 1, 2, 1, 2, 2]);
    expect(clusterSpeakers(vectors, { numSpeakers: 1 })).toEqual([1, 1, 1, 1, 1, 1]);
    expect(clusterSpeakers([])).toEqual([]);
  });

  it("folds a one-off stray window into the nearest real speaker", () => {
    const stray = new Float32Array(dim).map(() => rng() - 0.5);
    const vectors = [...Array.from({ length: 10 }, () => near(a, 0.2, rng)), near(stray, 0.01, rng), ...Array.from({ length: 10 }, () => near(b, 0.2, rng))];
    expect(new Set(clusterSpeakers(vectors)).size).toBe(2);
  });

  it("handles more windows than it clusters directly", () => {
    const vectors = Array.from({ length: 900 }, (_, i) => near(i % 2 ? a : b, 0.2, rng));
    const labels = clusterSpeakers(vectors);
    expect(new Set(labels).size).toBe(2);
    expect(labels.every((l, i) => l === (i % 2 ? 2 : 1))).toBe(true);
  });

  it("turns window labels into speaker turns inside the speech", () => {
    const regions = [{ start: 0, end: 3 }, { start: 3.5, end: 6 }];
    const windows = embeddingWindows(regions);
    expect(windows.length).toBeGreaterThan(4);
    const labels = windows.map((w) => (w.start < 3.2 ? 1 : 2));
    const turns = speakerTurns(regions, windows, labels);
    expect(turns).toEqual([{ start: 0, end: 3, speaker: 1 }, { start: 3.5, end: 6, speaker: 2 }]);
    expect(speakerAt(turns, 1)).toBe(1);
    expect(speakerAt(turns, 3.1)).toBe(1);
    expect(speakerAt(turns, 3.4)).toBe(2);
    expect(speakerAt(turns, 5)).toBe(2);
    expect(speakerAt(turns, 9)).toBeUndefined();
  });

  it("labels words and shows speaker changes in the transcript", () => {
    const words: TranscriptWord[] = ["hi", "there", "hello", "back"].map((text, i) => ({ id: i + 1, text, startSourceSeconds: i * 2, endSourceSeconds: i * 2 + 0.5, confidence: 1, isFiller: false }));
    expect(regionsFromWords(words, 1.6)).toEqual([{ start: 0, end: 6.5 }]);
    const labelled = labelWordSpeakers(words, [{ start: 0, end: 3, speaker: 1 }, { start: 3.5, end: 7, speaker: 2 }]);
    expect(labelled.map((w) => w.speaker)).toEqual([1, 1, 2, 2]);
    const text = formatTranscript(labelled.map((w) => ({ ...w, start: w.startSourceSeconds, end: w.endSourceSeconds, elementId: "e", mediaId: "m" })), { speakerNames: { "2": "Maria" } });
    expect(text).toContain("[Speaker 1]");
    expect(text).toContain("[Maria]");
    expect(text.indexOf("[Speaker 1]")).toBeLessThan(text.indexOf("[Maria]"));
  });
});

describe("bundled models", () => {
  const body = Buffer.from("not really a model, but checked like one");
  const spec: ModelSpec = { id: "test", file: "test.onnx", url: "", sha256: createHash("sha256").update(body).digest("hex"), bytes: body.length, about: "test" };
  let server: http.Server;
  let base = "";
  let hits = 0;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      hits++;
      res.writeHead(200).end(req.url === "/good" ? body : Buffer.from("tampered"));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("the build script downloads once, checks the checksum and refuses a bad file", async () => {
    const dir = path.join(tempWorkspace("models"), "models");
    await expect(fetchModel(dir, { ...spec, url: `${base}/bad` }, { tries: 1 })).rejects.toThrow(/checksum mismatch/);
    expect(fs.readdirSync(dir)).toEqual([]);
    const good = { ...spec, url: `${base}/good` };
    const file = await fetchModel(dir, good);
    expect(fs.readFileSync(file)).toEqual(body);
    const before = hits;
    expect(await fetchModel(dir, good)).toBe(file);
    expect(hits).toBe(before);
  });

  it("the app finds a model without the network, and says what to do when one is missing or damaged", async () => {
    const dir = path.join(tempWorkspace("find-models"), "models");
    const local = { ...spec, file: "find-test.onnx", url: `${base}/good` };
    const before = hits;
    await expect(findModel(dir, local)).rejects.toThrow(/test model \(find-test\.onnx\) is missing.*reinstalling.*find-test\.onnx/s);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, local.file), "x".repeat(body.length));
    await expect(findModel(dir, local)).rejects.toThrow(/damaged/);
    fs.writeFileSync(path.join(dir, local.file), body);
    expect(await findModel(dir, local)).toBe(path.join(dir, local.file));
    expect(hits).toBe(before);
  });

  it("credits every model in the licence file that ships with them", () => {
    const text = fs.readFileSync(new URL("../models/LICENSES.txt", import.meta.url), "utf8");
    for (const m of Object.values(MODELS)) expect(text, m.id).toContain(m.file);
  });
});

const fx = await speakerFixtures();

describe("diarization with the real model", () => {
  let host: EngineHost;

  beforeAll(() => {
    if (!fx) return;
    process.env.JAMCUT_MODEL_DIR = fx.modelDir;
    host = EngineHost.create({ workspaceRoot: tempWorkspace("diarize"), validate: true });
    host.newProject({ name: "Talk" });
  });
  afterAll(() => host?.dispose());

  it.runIf(fx)("tells two people apart and labels transcript words", async () => {
    const imp = await host.importMedia([fx!.twoSpeakers]);
    const mediaId = imp.assets[0].id;
    host.mutate("add", "t", (ctx) => addMediaToTimeline(ctx, ctx.draft.media[mediaId], {}));
    // A transcript made before diarization gets its words labelled afterwards.
    const spans = [[1.6, 3.4], [4.5, 6.4], [9.4, 11.3], [12.3, 14.5]];
    const words: TranscriptWord[] = spans.map(([a, b], i) => ({ id: i + 1, text: `w${i}`, startSourceSeconds: a, endSourceSeconds: b, confidence: 1, isFiller: false }));
    host.store.saveTranscript({ mediaId, language: "en", model: "test", createdAt: 0, durationSourceSeconds: 16, words });

    const job = host.speakers.start([mediaId]);
    const done = await host.jobs.wait(job.id, 120_000);
    expect(done.status, done.error).toBe("done");
    const turns = host.speakers.maps()[mediaId].turns;
    expect(new Set(turns.map((t) => t.speaker))).toEqual(new Set([1, 2]));
    expect(speakerAt(turns, 2.5)).toBe(1);
    expect(speakerAt(turns, 5.5)).toBe(1);
    expect(speakerAt(turns, 10.5)).toBe(2);
    expect(speakerAt(turns, 13.5)).toBe(2);
    expect(host.transcripts.get(mediaId)!.words.map((w) => w.speaker)).toEqual([1, 1, 2, 2]);

    host.speakers.rename(2, "Guest");
    const tl = host.transcripts.get(mediaId)!.words.map((w) => ({ ...w, start: w.startSourceSeconds, end: w.endSourceSeconds, elementId: "e", mediaId }));
    expect(formatTranscript(tl, { speakerNames: host.speakers.names() })).toMatch(/\[Speaker 1\][\s\S]*\[Guest\]/);
  }, 180_000);
});
