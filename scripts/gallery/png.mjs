// Reads and writes the 8-bit RGB PNGs the gallery uses, so comparing pictures needs no extra library.
import { crc32, deflateSync, inflateSync } from "node:zlib";

/** @typedef {{ width: number, height: number, data: Buffer }} Picture RGB, top row first */

/** @returns {Picture} */
export function decodePng(file) {
  let at = 8;
  let width = 0;
  let height = 0;
  const parts = [];
  while (at < file.length) {
    const size = file.readUInt32BE(at);
    const type = file.toString("latin1", at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + size);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 2 || body[12] !== 0) throw new Error("Only 8-bit RGB PNGs without interlacing are supported");
    } else if (type === "IDAT") parts.push(body);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const row = width * 3;
  const data = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const left = x >= 3 ? data[y * row + x - 3] : 0;
      const up = y ? data[(y - 1) * row + x] : 0;
      const corner = y && x >= 3 ? data[(y - 1) * row + x - 3] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      data[y * row + x] = raw[y * (row + 1) + 1 + x] + guess;
    }
  }
  return { width, height, data };
}

/** @param {Picture} picture */
export function encodePng({ width, height, data }) {
  const row = width * 3;
  const raw = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (row + 1)] = y ? 2 : 1;
    for (let x = 0; x < row; x++) raw[y * (row + 1) + 1 + x] = data[y * row + x] - (y ? data[(y - 1) * row + x] : x >= 3 ? data[x - 3] : 0);
  }
  const chunk = (type, body) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, "latin1");
    body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

/** Half the size, each pixel the average of four. @param {Picture} p @returns {Picture} */
export function halve({ width, height, data }) {
  const w = width >> 1;
  const h = height >> 1;
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let c = 0; c < 3; c++) {
        const i = (y * 2 * width + x * 2) * 3 + c;
        out[(y * w + x) * 3 + c] = (data[i] + data[i + 3] + data[i + width * 3] + data[i + width * 3 + 3] + 2) >> 2;
      }
  return { width: w, height: h, data: out };
}

/** Pictures side by side. @param {Picture[]} pictures @returns {Picture} */
export function strip(pictures) {
  const { width, height } = pictures[0];
  const out = Buffer.alloc(width * pictures.length * height * 3);
  for (const [i, p] of pictures.entries())
    for (let y = 0; y < height; y++) p.data.copy(out, (y * pictures.length + i) * width * 3, y * width * 3, (y + 1) * width * 3);
  return { width: width * pictures.length, height, data: out };
}

/** How far apart two pictures are: the mean difference (0..255) and the share of clearly different pixels. */
export function difference(a, b) {
  if (a.width !== b.width || a.height !== b.height) return { mean: 255, share: 1 };
  let sum = 0;
  let far = 0;
  for (let i = 0; i < a.data.length; i += 3) {
    const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
    sum += d;
    if (d > 20) far++;
  }
  const pixels = a.data.length / 3;
  return { mean: sum / pixels, share: far / pixels };
}
