// The gallery's own sample pictures, drawn here so nothing has to be licensed or downloaded.
/** @typedef {import("./png.mjs").Picture} Picture */

const W = 1280;
const H = 720;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));
const inEllipse = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

/** @returns {Picture} */
function paint(at) {
  const data = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [r, g, b] = at(x / W, y / H);
      const i = (y * W + x) * 3;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  return { width: W, height: H, data };
}

/** The person in picture A, in head, hair and body parts. */
function person(x, y) {
  const wide = x * (W / H);
  if (inEllipse(wide, y, 0.62, 0.4, 0.085, 0.115)) return y < 0.33 ? "hair" : "skin";
  if (inEllipse(wide, y, 0.62, 0.37, 0.1, 0.12)) return "hair";
  if (Math.abs(wide - 0.62) < 0.035 && y > 0.48 && y < 0.58) return "skin";
  if (inEllipse(wide, y, 0.62, 0.86, 0.2, 0.32)) return "shirt";
  return null;
}

/** A: a person in front of hills at sunset. Skin, sky, greens, darks and highlights for judging colour. */
export const pictureA = () =>
  paint((x, y) => {
    const part = person(x, y);
    if (part === "skin") return mix([232, 178, 142], [168, 108, 80], (x * (W / H) - 0.54) / 0.17);
    if (part === "hair") return [52, 34, 28];
    if (part === "shirt") return Math.floor(y * 40) % 4 === 0 ? [236, 232, 222] : [36, 92, 160];
    const wide = x * (W / H);
    if (y > 0.66 + 0.06 * Math.sin(x * 9)) return Math.floor(x * 64 + y * 20) % 8 === 0 ? [38, 74, 34] : mix([74, 132, 56], [30, 62, 36], (y - 0.66) / 0.34);
    if (y > 0.5 + 0.08 * Math.sin(x * 5 + 1)) return [92, 84, 120];
    if (inEllipse(wide, y, 1.35, 0.3, 0.09, 0.09)) return [255, 244, 206];
    return mix([70, 118, 190], [250, 176, 110], y / 0.55);
  });

/** White where picture A shows the person: the subject mask. */
export const maskA = () => paint((x, y) => (person(x, y) ? [255, 255, 255] : [0, 0, 0]));

/** B: a city at dusk, for the other side of a transition. */
export const pictureB = () =>
  paint((x, y) => {
    const block = Math.floor(x * 11);
    const top = 0.3 + ((block * 37) % 29) / 70;
    if (y > 0.9) return [30, 32, 44];
    if (y > top) {
      const window = (x * 66) % 2 > 1 && (y * 36) % 2 > 1;
      return window && (Math.floor(x * 33) * 7 + Math.floor(y * 18) * 13) % 5 < 3 ? [255, 214, 120] : [40 + block * 3, 48, 78 + (block % 3) * 14];
    }
    return mix([24, 30, 74], [196, 92, 132], y / 0.8);
  });

/** Picture A with camera noise (the same noise every time), for looks that remove it. */
export const noisyA = () => {
  const a = pictureA();
  let seed = 1;
  for (let i = 0; i < a.data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    a.data[i] = Math.max(0, Math.min(255, a.data[i] + ((seed >>> 24) % 41) - 20));
  }
  return a;
};

/** Picture A with a green screen where the scenery was. */
export const greenA = () => {
  const a = pictureA();
  const mask = maskA();
  for (let i = 0; i < a.data.length; i += 3) if (!mask.data[i]) Buffer.from([0, 177, 64]).copy(a.data, i);
  return a;
};
