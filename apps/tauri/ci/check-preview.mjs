// Checks a screenshot of the native preview page (R0.3, web/preview.js) for what only a picture of
// the screen can show: that the video drawn by Rust is under the webview and the HTML is over it.
//
//   node apps/tauri/ci/check-preview.mjs screenshot.png report.json [--summary out.md]
//
// It finds the stage by its #00ff80 outline, then samples it: the colour bars must show where the
// page is transparent (else the webview is opaque or the native layer is missing), the solid #ff8000
// box must show over the video (else the native layer is on top), and the half-transparent band must
// darken the bars under it (the page is blended, not cut out). Colours are matched loosely: phone
// simulators can hand back Display P3 pixels.
import fs from "node:fs";
import zlib from "node:zlib";

const [shot, reportFile] = process.argv.slice(2);
const summaryAt = process.argv.indexOf("--summary");
const summaryFile = summaryAt > 0 ? process.argv[summaryAt + 1] : null;
if (!shot || !reportFile) {
  console.error("usage: check-preview.mjs screenshot.png report.json [--summary out.md]");
  process.exit(2);
}

/** Decodes an 8-bit, non-interlaced RGB or RGBA PNG (what screenshot tools write). */
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let pos = 8;
  let width = 0, height = 0, depth = 0, type = 0, interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const kind = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (kind === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      depth = data[8];
      type = data[9];
      interlace = data[12];
    } else if (kind === "IDAT") idat.push(data);
    else if (kind === "IEND") break;
    pos += 12 + len;
  }
  const channels = { 2: 3, 6: 4 }[type];
  if (!channels || depth !== 8 || interlace) throw new Error(`unsupported PNG (colour type ${type}, depth ${depth}, interlace ${interlace})`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = Buffer.alloc(width * height * 3);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) line.copy(px, (y * width + x) * 3, x * channels, x * channels + 3);
    prev = line;
  }
  return { width, height, at: (x, y) => [...px.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)] };
}

const img = decodePng(fs.readFileSync(shot));
const report = JSON.parse(fs.readFileSync(reportFile, "utf8"));
const results = [];
const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail });

// The outline: a green no bar has (the green bar has no blue, the cyan bar is as blue as green).
const isOutline = ([r, g, b]) => g > 180 && g - r > 100 && g - b > 60 && b > 100;
let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1, count = 0;
for (let y = 0; y < img.height; y++)
  for (let x = 0; x < img.width; x++)
    if (isOutline(img.at(x, y))) {
      count++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
check("outline found", count > 200, `${count} outline pixels, box ${x0},${y0} to ${x1},${y1} in ${img.width}×${img.height}`);

if (count > 200) {
  // The outline is 4 CSS pixels outside the stage: find the screenshot's scale from the stage's size.
  const css = report.stage.css;
  const scale = (x1 - x0 + 1) / (css.width + 8);
  const inset = 4 * scale;
  const stage = { x: x0 + inset, y: y0 + inset, w: x1 - x0 + 1 - 2 * inset, h: y1 - y0 + 1 - 2 * inset };
  check("stage is 16:9", Math.abs(stage.w / stage.h - 16 / 9) < 0.04, `stage ${stage.w.toFixed(0)}×${stage.h.toFixed(0)} px, scale ${scale.toFixed(2)}`);
  const sample = (fx, fy) => {
    const x = Math.round(stage.x + fx * stage.w), y = Math.round(stage.y + fy * stage.h);
    // The median of a 5×5 patch, per channel: one stray pixel (text, an edge) does not decide.
    const patch = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) patch.push(img.at(Math.min(img.width - 1, Math.max(0, x + dx)), Math.min(img.height - 1, Math.max(0, y + dy))));
    return [0, 1, 2].map((c) => patch.map((p) => p[c]).sort((a, b) => a - b)[12]);
  };
  const hi = (v) => v > 190, lo = (v) => v < 120;
  const bars = [
    ["white", ([r, g, b]) => hi(r) && hi(g) && hi(b)],
    ["yellow", ([r, g, b]) => hi(r) && hi(g) && b < 130],
    ["cyan", ([r, g, b]) => lo(r) && hi(g) && hi(b)],
    ["green", ([r, g, b]) => lo(r) && hi(g) && lo(b)],
    ["magenta", ([r, g, b]) => hi(r) && lo(g) && hi(b)],
    ["red", ([r, g, b]) => hi(r) && lo(g) && lo(b)],
    ["blue", ([r, g, b]) => lo(r) && lo(g) && hi(b)],
    ["black", ([r, g, b]) => r < 60 && g < 60 && b < 60],
  ];
  // Bars, a third of the way down: the menu covers the top right, the band the middle.
  bars.forEach(([name, test], i) => {
    const c = sample((i + 0.5) / 8, 0.33);
    check(`native video shows through: ${name} bar`, test(c), `rgb(${c.join(", ")})`);
  });
  const solid = sample(0.15, 0.83);
  check("HTML is over the video: solid box", solid[0] > 190 && solid[1] > 85 && solid[1] < 175 && solid[2] < 90, `rgb(${solid.join(", ")})`);
  const greyed = sample(0.5 / 8, 0.5);
  const grey = Math.max(...greyed) - Math.min(...greyed) < 40 && greyed.every((v) => v > 85 && v < 175);
  check("HTML is blended over the video: band over white", grey, `rgb(${greyed.join(", ")})`);
  const darkRed = sample(5.5 / 8, 0.5);
  check("HTML is blended over the video: band over red", darkRed[0] > 85 && darkRed[0] < 175 && darkRed[1] < 70 && darkRed[2] < 70, `rgb(${darkRed.join(", ")})`);
}

const ok = results.every((r) => r.ok);
const lines = results.map((r) => `${r.ok ? "✅" : "❌"} ${r.name} — ${r.detail}`);
console.log(lines.join("\n"));
const s = report.status ?? {};
const f = s.frames ?? {};
const facts = [
  `method: ${s.method}`,
  `GPU: ${s.gpu ? `${s.gpu.name} (${s.gpu.backend}, ${s.gpu.deviceType})` : "none"}${s.error ? `; error: ${s.error}` : ""}`,
  `surface: ${s.surface ?? "–"}, ${s.size?.join("×")}`,
  `frames: ${f.frames} shown, ${f.uploads} uploaded, ${f.fps?.toFixed(1)} fps, interval ${f.intervalMs?.toFixed(1)} ms (p95 ${f.intervalP95Ms?.toFixed(1)}, max ${f.intervalMaxMs?.toFixed(1)}), CPU ${f.costMs?.toFixed(2)} ms a frame (p95 ${f.costP95Ms?.toFixed(2)})`,
];
console.log(facts.join("\n"));
if (summaryFile) fs.appendFileSync(summaryFile, [`### Native preview: ${ok ? "pass" : "FAIL"}`, "", ...facts.map((l) => `- ${l}`), "", ...lines.map((l) => `- ${l}`), ""].join("\n"));
process.exit(ok ? 0 : 1);
