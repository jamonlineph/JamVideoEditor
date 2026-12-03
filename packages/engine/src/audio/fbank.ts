import { fft } from "./dsp.js";

/**
 * Log mel filterbank features as Kaldi computes them (the input speaker-embedding models are
 * trained on): 25 ms Hamming frames every 10 ms, DC removal, 0.97 pre-emphasis, 512-point power
 * spectrum, 80 triangular mel bands from 20 Hz to Nyquist, natural log. Samples are scaled to the
 * 16-bit range first, as Kaldi reads WAV files. Returns `frames` rows of `bins` values.
 */
export function kaldiFbank(pcm: Float32Array, sampleRate = 16000, bins = 80): { data: Float32Array; frames: number; bins: number } {
  const len = Math.round(sampleRate * 0.025);
  const shift = Math.round(sampleRate * 0.01);
  const nfft = 512;
  const frames = pcm.length >= len ? 1 + Math.floor((pcm.length - len) / shift) : 0;
  const data = new Float32Array(frames * bins);
  const banks = melBanks(sampleRate, nfft, bins);
  const window = new Float64Array(len).map((_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (len - 1)));
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);
  const power = new Float64Array(nfft / 2);
  for (let f = 0; f < frames; f++) {
    const off = f * shift;
    let mean = 0;
    for (let i = 0; i < len; i++) mean += pcm[off + i];
    mean = (mean / len) * 32768;
    for (let i = 0; i < len; i++) re[i] = pcm[off + i] * 32768 - mean;
    for (let i = len - 1; i > 0; i--) re[i] -= 0.97 * re[i - 1];
    re[0] -= 0.97 * re[0];
    for (let i = 0; i < len; i++) re[i] *= window[i];
    re.fill(0, len);
    im.fill(0);
    fft(re, im);
    for (let k = 0; k < nfft / 2; k++) power[k] = re[k] * re[k] + im[k] * im[k];
    for (let m = 0; m < bins; m++) {
      const { first, weights } = banks[m];
      let e = 0;
      for (let j = 0; j < weights.length; j++) e += weights[j] * power[first + j];
      data[f * bins + m] = Math.log(Math.max(e, 1.1920929e-7));
    }
  }
  return { data, frames, bins };
}

const mel = (hz: number) => 1127 * Math.log(1 + hz / 700);

function melBanks(sampleRate: number, nfft: number, bins: number): { first: number; weights: Float64Array }[] {
  const low = mel(20);
  const high = mel(sampleRate / 2);
  const delta = (high - low) / (bins + 1);
  const out: { first: number; weights: Float64Array }[] = [];
  for (let m = 0; m < bins; m++) {
    const left = low + m * delta;
    const center = left + delta;
    const right = center + delta;
    const w: number[] = [];
    let first = -1;
    for (let k = 0; k < nfft / 2; k++) {
      const x = mel((k * sampleRate) / nfft);
      if (x <= left || x >= right) continue;
      if (first < 0) first = k;
      while (first + w.length < k) w.push(0);
      w.push(x <= center ? (x - left) / (center - left) : (right - x) / (right - center));
    }
    out.push({ first: Math.max(0, first), weights: Float64Array.from(w) });
  }
  return out;
}

/** Subtract each band's mean over the given frames (cepstral mean normalization). */
export function meanNormalized(feats: { data: Float32Array; bins: number }, from: number, to: number): Float32Array {
  const { bins } = feats;
  const n = to - from;
  const out = feats.data.slice(from * bins, to * bins);
  for (let b = 0; b < bins; b++) {
    let sum = 0;
    for (let f = 0; f < n; f++) sum += out[f * bins + b];
    const mean = sum / n;
    for (let f = 0; f < n; f++) out[f * bins + b] -= mean;
  }
  return out;
}
