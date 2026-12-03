import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMediaToTimeline } from "@jamcut/core";
import { EngineHost, sdrStillFilters } from "../src/index.js";
import { MEDIA_DIR, rgbAt, tempWorkspace } from "./media.js";

// Reference math (BT.2100 PQ and HLG, BT.2390 EETF to 203-nit SDR white, BT.1886 encode).
const M1 = 0.1593017578125, M2 = 78.84375, C1 = 0.8359375, C2 = 18.8515625, C3 = 18.6875;
const pqEncode = (nits: number) => {
  const y = Math.pow(Math.min(1, Math.max(0, nits / 10000)), M1);
  return Math.pow((C1 + C2 * y) / (1 + C3 * y), M2);
};
const pqDecode = (e: number) => {
  const p = Math.pow(e, 1 / M2);
  return 10000 * Math.pow(Math.max(p - C1, 0) / (C2 - C3 * p), 1 / M1);
};
const hlgDecodeGrey = (e: number) => {
  const scene = e <= 0.5 ? (e * e) / 3 : (Math.exp((e - 0.55991073) / 0.17883277) + 0.28466892) / 12;
  return 1000 * Math.pow(scene, 1.2);
};
function eetf(nits: number, peak: number) {
  const srcMax = pqEncode(peak);
  let e = pqEncode(nits) / srcMax;
  const maxLum = pqEncode(203) / srcMax;
  const ks = 1.5 * maxLum - 0.5;
  if (e > ks) {
    const t = (e - ks) / (1 - ks);
    e = (2 * t ** 3 - 3 * t ** 2 + 1) * ks + (t ** 3 - 2 * t ** 2 + t) * (1 - ks) + (-2 * t ** 3 + 3 * t ** 2) * maxLum;
  }
  return pqDecode(Math.min(e, 1) * srcMax);
}
const sdrCode = (nits: number) => 255 * Math.pow(Math.min(1, nits / 203), 1 / 2.4);

const W = 640;
const H = 360;
const PATCHES = 8;

/**
 * Write a 1 s, 10-bit BT.2020 clip whose vertical patches hold the given R'G'B' code values. The
 * YCbCr conversion is done here (BT.2020 non-constant luminance, limited range), so the clip does
 * not depend on how a given FFmpeg version's scale filter converts and tags colors.
 */
function hdrClip(name: string, transfer: "smpte2084" | "arib-std-b67", patches: [number, number, number][], x265 = "") {
  const out = path.join(MEDIA_DIR, name);
  if (fs.existsSync(out)) return out;
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  const ycc = patches.map((rgb) => {
    const [r, g, b] = rgb.map((v) => Math.min(1, Math.max(0, v)));
    const y = 0.2627 * r + 0.678 * g + 0.0593 * b;
    return [Math.round(64 + 876 * y), Math.round(512 + 896 * ((b - y) / 1.8814)), Math.round(512 + 896 * ((r - y) / 1.4746))];
  });
  // yuv420p10le: a full-size Y plane, then quarter-size Cb and Cr planes (each patch is an even
  // number of pixels wide, so every 2x2 block lies within one patch).
  const raw = Buffer.alloc(W * H * 2 + 2 * (W / 2) * (H / 2) * 2);
  const patchAt = (x: number) => Math.floor((x * PATCHES) / W);
  let o = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, o += 2) raw.writeUInt16LE(ycc[patchAt(x)][0], o);
  for (const c of [1, 2]) for (let y = 0; y < H / 2; y++) for (let x = 0; x < W / 2; x++, o += 2) raw.writeUInt16LE(ycc[patchAt(x * 2)][c], o);
  const rawFile = path.join(MEDIA_DIR, `${process.pid}-${name}.yuv`);
  fs.writeFileSync(rawFile, raw);
  const tmp = path.join(MEDIA_DIR, `${process.pid}-${name}`);
  execFileSync("ffmpeg", [
    "-v", "error", "-y", "-stream_loop", "-1", "-f", "rawvideo", "-pix_fmt", "yuv420p10le", "-s", `${W}x${H}`, "-r", "30", "-i", rawFile, "-t", "1",
    // The color tags go on the frames (setparams), into x265's own settings and on the output.
    "-vf", `setparams=range=tv:color_primaries=bt2020:color_trc=${transfer}:colorspace=bt2020nc`,
    "-c:v", "libx265", "-x265-params", `lossless=1:log-level=error:colorprim=bt2020:transfer=${transfer}:colormatrix=bt2020nc${x265}`,
    "-color_primaries", "bt2020", "-color_trc", transfer, "-colorspace", "bt2020nc", "-color_range", "tv", tmp,
  ]);
  fs.rmSync(rawFile);
  fs.renameSync(tmp, out);
  return out;
}

// Linear BT.709 -> BT.2020.
const to2020 = ([r, g, b]: number[]) => [
  0.6274 * r + 0.3293 * g + 0.0433 * b,
  0.0691 * r + 0.9195 * g + 0.0114 * b,
  0.0164 * r + 0.088 * g + 0.8956 * b,
];

const GREYS_PQ = [5, 50, 100, 203, 400, 1000];
// An in-gamut BT.709 color at about 58 nits (below the knee, so only the gamut and curve apply).
const SKIN_709 = [0.5, 0.25, 0.1];
const PQ_PATCHES: [number, number, number][] = [
  ...GREYS_PQ.map((n) => [pqEncode(n), pqEncode(n), pqEncode(n)] as [number, number, number]),
  to2020(SKIN_709).map((v) => pqEncode(v * 203)) as [number, number, number],
  // Pure BT.2020 green: outside BT.709, so it is pulled toward grey rather than clipped.
  [pqEncode(0), pqEncode(150), pqEncode(0)],
];
const HLG_SIGNALS = [0.25, 0.5, 0.75, 0.9];

let host: EngineHost;

beforeAll(() => {
  host = EngineHost.create({ workspaceRoot: tempWorkspace("hdr"), validate: true });
  host.newProject({ name: "HDR", canvas: { aspectRatio: "16:9", resolution: "720p" } });
});
afterAll(() => host.dispose());

async function renderClip(file: string) {
  const imp = await host.importMedia([file]);
  const asset = imp.assets[0];
  const id = host.mutate("add", "t", (c) => addMediaToTimeline(c, c.draft.media[asset.id], { index: 0 }).id).result;
  const frame = await host.render.captureFrame({ timeSeconds: 0.5, shortSide: 360, format: "png" });
  host.undo("t");
  void id;
  return { asset, frame, patch: (i: number) => rgbAt(frame.path, (i + 0.5) / PATCHES, 0.5) };
}

describe("HDR tone mapping", () => {
  it("tone-maps PQ video to SDR in the compositor", async () => {
    const file = hdrClip("hdr_pq.mp4", "smpte2084", PQ_PATCHES, ":max-cll=1000,400");
    const { asset, frame, patch } = await renderClip(file);
    expect(asset.colorTransfer).toBe("smpte2084");
    expect(asset.hdrPeakNits).toBe(1000);
    expect(frame.warnings).toEqual([]);
    const greys = GREYS_PQ.map((_, i) => patch(i));
    GREYS_PQ.forEach((nits, i) => {
      const want = sdrCode(eetf(nits, 1000));
      for (const c of greys[i]) expect(Math.abs(c - want), `${nits} nits: got ${greys[i]}, want ${want.toFixed(1)}`).toBeLessThanOrEqual(5);
    });
    // Brighter in, brighter out; highlights roll off instead of clipping early.
    for (let i = 1; i < greys.length; i++) expect(greys[i][1]).toBeGreaterThan(greys[i - 1][1]);
    expect(greys[2][1]).toBeLessThan(230); // 100 nits stays below SDR white
    expect(greys[5][1]).toBeGreaterThanOrEqual(250);
    // The in-gamut color comes back as the BT.709 color it was made from.
    const skin = patch(6);
    SKIN_709.forEach((v, c) => expect(Math.abs(skin[c] - 255 * Math.pow(v, 1 / 2.4)), `color ${skin}`).toBeLessThanOrEqual(6));
    // Thumbnails (FFmpeg with a LUT of the same math) match the compositor.
    const thumb = path.join(path.dirname(frame.path), "hdr-thumb.png");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "0.5", "-i", file, "-frames:v", "1", "-vf", `${sdrStillFilters(asset)}scale=640:360`, thumb]);
    for (const i of [1, 3, 5, 6]) {
      const a = rgbAt(thumb, (i + 0.5) / PATCHES, 0.5);
      const b = patch(i);
      for (let c = 0; c < 3; c++) expect(Math.abs(a[c] - b[c]), `patch ${i}: thumbnail ${a}, render ${b}`).toBeLessThanOrEqual(8);
    }
    // Wide-gamut green stays green and in range.
    const [r, g, b] = patch(7);
    expect(g).toBeGreaterThan(r + 60);
    expect(g).toBeGreaterThan(b + 60);
  });

  it("tone-maps HLG video with the same reference white as PQ", async () => {
    const file = hdrClip("hdr_hlg.mp4", "arib-std-b67", HLG_SIGNALS.map((e) => [e, e, e] as [number, number, number]).concat(Array(4).fill([0, 0, 0])));
    const { asset, patch } = await renderClip(file);
    expect(asset.colorTransfer).toBe("arib-std-b67");
    HLG_SIGNALS.forEach((e, i) => {
      const want = sdrCode(eetf(hlgDecodeGrey(e), 1000));
      const got = patch(i);
      for (const c of got) expect(Math.abs(c - want), `HLG ${e}: got ${got}, want ${want.toFixed(1)}`).toBeLessThanOrEqual(5);
    });
    // HLG 75% is reference white (203 nits), the same level as the PQ 203-nit patch.
    expect(Math.abs(patch(2)[1] - sdrCode(eetf(203, 1000)))).toBeLessThanOrEqual(5);
  });
});
