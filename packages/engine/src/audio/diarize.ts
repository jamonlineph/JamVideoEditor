import type { SpeakerTurn } from "@jamcut/core";

export interface TimeRange {
  start: number;
  end: number;
}

/** Windows embedded for diarization: about 1.5 s long, every 0.75 s, inside each speech region. */
export function embeddingWindows(regions: TimeRange[], opts: { window?: number; hop?: number; min?: number } = {}): TimeRange[] {
  const window = opts.window ?? 1.5;
  const hop = opts.hop ?? 0.75;
  const min = opts.min ?? 0.5;
  const out: TimeRange[] = [];
  for (const r of regions) {
    const len = r.end - r.start;
    if (len < min) continue;
    if (len <= window + hop / 2) {
      out.push({ start: r.start, end: r.end });
      continue;
    }
    let t = r.start;
    for (; t + window <= r.end + 1e-9; t += hop) out.push({ start: t, end: t + window });
    if (r.end - (t - hop + window) > hop / 2) out.push({ start: r.end - window, end: r.end });
  }
  return out;
}

function normalize(v: Float32Array): Float32Array {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}

function dot(a: Float32Array, b: Float32Array) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** Largest number of windows clustered directly; the rest join the nearest cluster centroid. */
const MAX_DIRECT = 600;

/**
 * Speaker labels for embeddings: average-linkage clustering on cosine similarity, merging while
 * the closest clusters are at least `threshold` similar (or until `numSpeakers` remain). Labels
 * are numbered 1, 2, ... in order of first appearance.
 */
export function clusterSpeakers(vectors: Float32Array[], opts: { threshold?: number; numSpeakers?: number } = {}): number[] {
  const n = vectors.length;
  if (!n) return [];
  const unit = vectors.map(normalize);
  const step = Math.max(1, n / MAX_DIRECT);
  const sample = n > MAX_DIRECT ? Array.from({ length: MAX_DIRECT }, (_, i) => Math.floor(i * step)) : unit.map((_, i) => i);
  const m = sample.length;
  const sim = new Float32Array(m * m);
  for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) sim[i * m + j] = sim[j * m + i] = dot(unit[sample[i]], unit[sample[j]]);
  const size = new Array<number>(m).fill(1);
  const alive = new Array<boolean>(m).fill(true);
  const owner = sample.map((_, i) => i);
  let clusters = m;
  const threshold = opts.threshold ?? DEFAULT_THRESHOLD;
  const target = opts.numSpeakers ? Math.max(1, Math.min(opts.numSpeakers, m)) : 1;
  while (clusters > target) {
    let best = -Infinity;
    let a = -1;
    let b = -1;
    for (let i = 0; i < m; i++) {
      if (!alive[i]) continue;
      for (let j = i + 1; j < m; j++) {
        if (alive[j] && sim[i * m + j] > best) {
          best = sim[i * m + j];
          a = i;
          b = j;
        }
      }
    }
    if (!opts.numSpeakers && best < threshold) break;
    // Lance-Williams update for average linkage.
    for (let k = 0; k < m; k++) {
      if (!alive[k] || k === a || k === b) continue;
      const v = (size[a] * sim[a * m + k] + size[b] * sim[b * m + k]) / (size[a] + size[b]);
      sim[a * m + k] = sim[k * m + a] = v;
    }
    size[a] += size[b];
    alive[b] = false;
    for (let i = 0; i < m; i++) if (owner[i] === b) owner[i] = a;
    clusters--;
  }
  // Tiny clusters (a window or two of noise, laughter, crosstalk) join the nearest real one,
  // unless the caller fixed the number of speakers.
  if (!opts.numSpeakers) {
    const minSize = Math.max(2, Math.ceil(m * 0.05));
    const big = [...new Set(owner)].filter((r) => size[r] >= minSize);
    if (big.length) {
      for (const r of [...new Set(owner)]) {
        if (size[r] >= minSize) continue;
        let best = big[0];
        for (const c of big) if (sim[r * m + c] > sim[r * m + best]) best = c;
        for (let i = 0; i < m; i++) if (owner[i] === r) owner[i] = best;
      }
    }
  }
  // Centroids of the clusters found, then every window joins the most similar one.
  const roots = [...new Set(owner)];
  const centroids = roots.map((r) => {
    const c = new Float32Array(unit[0].length);
    sample.forEach((idx, i) => {
      if (owner[i] !== r) return;
      for (let d = 0; d < c.length; d++) c[d] += unit[idx][d];
    });
    return normalize(c);
  });
  const raw = n > MAX_DIRECT
    ? unit.map((v) => {
        let bi = 0;
        for (let c = 1; c < centroids.length; c++) if (dot(v, centroids[c]) > dot(v, centroids[bi])) bi = c;
        return bi;
      })
    : owner.map((o) => roots.indexOf(o));
  const order = new Map<number, number>();
  return raw.map((c) => {
    if (!order.has(c)) order.set(c, order.size + 1);
    return order.get(c)!;
  });
}

/**
 * Cosine similarity at which two clusters count as one voice. Same-speaker windows of the CAM++
 * model mostly score above 0.5 and different speakers below 0.3; the middle leans toward merging,
 * since one person split in two is worse in captions than two similar voices joined.
 */
export const DEFAULT_THRESHOLD = 0.4;

/**
 * Speaker turns over the speech regions: every 10 ms takes the label of the window whose centre
 * is nearest, then turns shorter than `minTurn` join a neighbour.
 */
export function speakerTurns(regions: TimeRange[], windows: TimeRange[], labels: number[], minTurn = 0.4): SpeakerTurn[] {
  const turns: SpeakerTurn[] = [];
  const centres = windows.map((w) => (w.start + w.end) / 2);
  for (const r of regions) {
    const inside = windows.map((w, i) => i).filter((i) => windows[i].end > r.start && windows[i].start < r.end);
    if (!inside.length) continue;
    let cur: SpeakerTurn | null = null;
    for (let t = r.start; t < r.end; t += 0.01) {
      let best = inside[0];
      for (const i of inside) if (Math.abs(centres[i] - t) < Math.abs(centres[best] - t)) best = i;
      const speaker = labels[best];
      if (cur && cur.speaker === speaker) cur.end = Math.min(r.end, t + 0.01);
      else {
        cur = { start: t, end: Math.min(r.end, t + 0.01), speaker };
        turns.push(cur);
      }
    }
  }
  // Fold short turns into the longer neighbour (they are mostly window-edge noise).
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < turns.length; i++) {
      const t = turns[i];
      if (t.end - t.start >= minTurn || turns.length === 1) continue;
      const prev = turns[i - 1];
      const next = turns[i + 1];
      const near = (o?: SpeakerTurn) => o && Math.min(Math.abs(o.end - t.start), Math.abs(t.end - o.start)) < 0.05;
      const target = [prev, next].filter(near).sort((x, y) => y!.end - y!.start - (x!.end - x!.start))[0];
      if (!target) continue;
      target.start = Math.min(target.start, t.start);
      target.end = Math.max(target.end, t.end);
      turns.splice(i, 1);
      changed = true;
      break;
    }
  }
  // Join touching turns of the same speaker.
  const out: SpeakerTurn[] = [];
  for (const t of turns) {
    const last = out[out.length - 1];
    if (last && last.speaker === t.speaker && t.start - last.end < 0.05) last.end = t.end;
    else out.push({ ...t });
  }
  return out.map((t) => ({ start: Math.round(t.start * 1000) / 1000, end: Math.round(t.end * 1000) / 1000, speaker: t.speaker }));
}

/** Speech regions from transcript words: words closer than `gap` seconds join one region. */
export function regionsFromWords(words: { startSourceSeconds: number; endSourceSeconds: number }[], gap = 0.3): TimeRange[] {
  const out: TimeRange[] = [];
  for (const w of [...words].sort((a, b) => a.startSourceSeconds - b.startSourceSeconds)) {
    const last = out[out.length - 1];
    if (last && w.startSourceSeconds - last.end < gap) last.end = Math.max(last.end, w.endSourceSeconds);
    else out.push({ start: w.startSourceSeconds, end: w.endSourceSeconds });
  }
  return out;
}
