import { SFX_CATALOG, type AudioEffectInstance } from "@jamcut/core";
import { MIX_SAMPLE_RATE } from "./mix.js";

/** Seeded PRNG (mulberry32) so synthesized SFX are 100% deterministic across runs. */
function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const TAU = Math.PI * 2;
const clamp = (x: number, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, x));

export interface SynthesizedSfx {
  /** Interleaved stereo float32 PCM. */
  samples: Float32Array;
  sampleRate: number;
  channels: 2;
  durationSeconds: number;
}

/** Synthesize a single-pole state-variable bandpass/lowpass step. */
class SimpleFilter {
  private lp = 0;
  private bp = 0;
  band(x: number, freq: number, q: number, sr: number): number {
    const f = Math.min(0.45, (2 * Math.sin((Math.PI * Math.min(freq, sr * 0.4)) / sr)));
    const damp = 1 / Math.max(0.5, q);
    this.lp += f * this.bp;
    const hp = x - this.lp - damp * this.bp;
    this.bp += f * hp;
    return this.bp;
  }
  low(x: number, freq: number, sr: number): number {
    const a = 1 - Math.exp((-TAU * Math.max(20, Math.min(freq, sr * 0.45))) / sr);
    this.lp += a * (x - this.lp);
    return this.lp;
  }
}

/**
 * Deterministically synthesize one of the built-in procedural SFX (from `SFX_CATALOG`)
 * into interleaved 48 kHz stereo Float32 PCM. No external audio files or subprocesses required.
 */
export function synthesizeSfx(sfxId: string, opts: { durationSeconds?: number; sampleRate?: number } = {}): SynthesizedSfx {
  const def = SFX_CATALOG.find((s) => s.id === sfxId);
  const sr = opts.sampleRate ?? MIX_SAMPLE_RATE;
  const dur = Math.max(0.05, Math.min(30, opts.durationSeconds ?? def?.data.defaultDurationSeconds ?? 0.5));
  const frames = Math.round(dur * sr);
  const out = new Float32Array(frames * 2);
  const rng = makeRng(hashSeed(sfxId));
  const white = () => rng() * 2 - 1;
  const fL = new SimpleFilter();
  const fR = new SimpleFilter();
  const f2 = new SimpleFilter();

  let phase = 0;
  let phase2 = 0;
  let pink0 = 0, pink1 = 0, pink2 = 0, brown = 0;
  const nextPink = () => {
    const w = white();
    pink0 = 0.997 * pink0 + w * 0.029;
    pink1 = 0.985 * pink1 + w * 0.032;
    pink2 = 0.950 * pink2 + w * 0.048;
    return (pink0 + pink1 + pink2 + w * 0.18) * 1.4;
  };
  const nextBrown = () => {
    brown = clamp((brown + 0.02 * white()) / 1.02, -1, 1);
    return brown * 2.5;
  };

  for (let i = 0; i < frames; i++) {
    const t = i / sr;
    const p = i / Math.max(1, frames - 1);
    let l = 0;
    let r = 0;

    switch (sfxId) {
      case "whoosh_fast":
      case "whoosh_slow":
      case "whoosh_deep":
      case "whoosh_whip":
      case "swish": {
        const bell = Math.sin(Math.PI * Math.pow(p, sfxId === "whoosh_whip" ? 0.65 : 0.9)) ** 2;
        const lo = sfxId === "whoosh_deep" ? 90 : sfxId === "swish" ? 900 : 220;
        const hi = sfxId === "whoosh_deep" ? 750 : sfxId === "swish" ? 5200 : 3400;
        const fc = lo + (hi - lo) * Math.sin(Math.PI * p);
        const q = sfxId === "whoosh_whip" ? 3.2 : 1.6;
        const nL = white();
        const nR = white();
        const pan = 0.35 + 0.65 * p;
        l = fL.band(nL, fc, q, sr) * bell * (1.2 - pan * 0.5);
        r = fR.band(nR, fc * 1.06, q, sr) * bell * (0.7 + pan * 0.5);
        if (sfxId === "whoosh_deep") {
          phase += (TAU * (85 - 45 * p)) / sr;
          const sub = Math.sin(phase) * bell * 0.45;
          l += sub;
          r += sub;
        }
        break;
      }
      case "riser_short":
      case "riser_long": {
        const env = Math.pow(p, 2.1) * (p > 0.97 ? (1 - p) / 0.03 : 1);
        const freq = 90 * Math.pow(18, p * p);
        phase += (TAU * freq) / sr;
        phase2 += (TAU * freq * 1.015) / sr;
        const tone = (Math.sin(phase) + Math.sin(phase2) * 0.6 + (Math.sin(phase * 2) * 0.25)) * 0.3;
        const air = fL.band(white(), 300 + 5500 * p * p, 2.0, sr) * 0.55;
        l = (tone + air) * env;
        r = (tone + fR.band(white(), 340 + 5800 * p * p, 2.0, sr) * 0.55) * env;
        break;
      }
      case "reverse_cymbal": {
        const env = Math.pow(p, 3.2) * (p > 0.96 ? (1 - p) / 0.04 : 1);
        const n = white();
        l = (fL.band(n, 4800, 0.9, sr) * 0.5 + f2.band(white(), 8200, 1.3, sr) * 0.4) * env;
        r = (fR.band(white(), 5200, 0.9, sr) * 0.5 + n * 0.15) * env;
        break;
      }
      case "bass_drop":
      case "cinematic_hit": {
        const f0 = sfxId === "bass_drop" ? 115 : 155;
        const f1 = 30;
        const freq = f1 + (f0 - f1) * Math.exp(-t * (sfxId === "bass_drop" ? 2.4 : 5.5));
        phase += (TAU * freq) / sr;
        const env = Math.min(1, t / 0.008) * Math.exp(-t * (sfxId === "bass_drop" ? 1.8 : 2.1));
        const sub = Math.tanh(Math.sin(phase) * 1.6) * env * 0.85;
        const punch = sfxId === "cinematic_hit" ? fL.low(white(), 900 * Math.exp(-t * 8) + 80, sr) * Math.exp(-t * 5) * 0.7 : 0;
        l = sub + punch;
        r = sub + punch * 0.95;
        break;
      }
      case "tape_stop": {
        const env = Math.min(1, t / 0.005) * (1 - Math.pow(p, 3));
        const freq = 420 * Math.pow(0.08, Math.pow(p, 1.4));
        phase += (TAU * freq) / sr;
        const s = (Math.sin(phase) * 0.6 + Math.sin(phase * 2) * 0.25 + fL.low(white(), freq * 2, sr) * 0.12) * env;
        l = s;
        r = s;
        break;
      }
      case "pop":
      case "bubble_pop": {
        const rising = sfxId === "bubble_pop";
        const freq = rising ? 260 + 520 * Math.pow(p, 0.7) : 480 * Math.exp(-t * 32) + 90;
        phase += (TAU * freq) / sr;
        const env = Math.sin(Math.PI * Math.min(1, p * 1.1)) * Math.exp(-t * (rising ? 16 : 24));
        l = r = Math.sin(phase) * env * 0.9;
        break;
      }
      case "click_crisp":
      case "keyboard_tap":
      case "toggle_switch": {
        const click = (at: number, f: number, decay: number, amp = 0.85) => {
          const dt = t - at;
          if (dt < 0) return 0;
          return (Math.sin(TAU * f * dt) * 0.45 + white() * 0.55) * Math.exp(-dt * decay) * amp;
        };
        const s =
          sfxId === "toggle_switch"
            ? click(0, 1400, 110, 0.8) + click(0.045, 950, 95, 0.75)
            : sfxId === "keyboard_tap"
              ? click(0, 380, 75, 0.6) + click(0.006, 2200, 180, 0.45)
              : click(0, 2600, 150, 0.85);
        l = r = fL.band(s, sfxId === "keyboard_tap" ? 1200 : 2800, 1.1, sr) * 1.1;
        break;
      }
      case "ding":
      case "chime":
      case "success_bell": {
        const tone = (at: number, freq: number, decay: number, amp: number) => {
          const dt = t - at;
          if (dt < 0) return 0;
          const e = Math.min(1, dt / 0.004) * Math.exp(-dt * decay);
          return (Math.sin(TAU * freq * dt) + 0.35 * Math.sin(TAU * freq * 2 * dt) + 0.12 * Math.sin(TAU * freq * 3 * dt)) * e * amp;
        };
        if (sfxId === "success_bell") {
          l = r = tone(0, 659.25, 5.5, 0.5) + tone(0.11, 987.77, 4.0, 0.55);
        } else if (sfxId === "chime") {
          l = tone(0, 523.25, 2.8, 0.32) + tone(0.05, 659.25, 2.6, 0.28) + tone(0.1, 783.99, 2.5, 0.25);
          r = tone(0, 523.25, 2.8, 0.28) + tone(0.05, 659.25, 2.6, 0.3) + tone(0.1, 1046.5, 2.4, 0.26);
        } else {
          l = r = tone(0, 1318.5, 5.2, 0.55);
        }
        break;
      }
      case "camera_shutter": {
        const click = (at: number, fc: number, decay: number, amp: number) => {
          const dt = t - at;
          if (dt < 0) return 0;
          return fL.band(white(), fc, 1.4, sr) * Math.exp(-dt * decay) * amp;
        };
        const a = click(0, 2600, 95, 1.2);
        const b = t > 0.055 ? fR.band(white(), 1800, 1.8, sr) * Math.exp(-(t - 0.055) * 110) * 1.1 : 0;
        const c = t > 0.07 ? Math.sin(TAU * 190 * (t - 0.07)) * Math.exp(-(t - 0.07) * 65) * 0.4 : 0;
        l = r = a + b + c;
        break;
      }
      case "swipe":
      case "page_flip": {
        const env = Math.sin(Math.PI * p) ** 1.5;
        const fc = sfxId === "page_flip" ? 1800 + 2600 * Math.sin(Math.PI * p) : 700 + 2200 * p;
        l = fL.band(white(), fc, 1.8, sr) * env * 1.1;
        r = fR.band(white(), fc * 1.08, 1.8, sr) * env * 1.1;
        break;
      }
      case "glitch_zap":
      case "electric_spark":
      case "static_burst": {
        const env = Math.min(1, t / 0.003) * (sfxId === "static_burst" ? (1 - p) ** 0.6 : Math.exp(-t * 9));
        if (sfxId === "static_burst") {
          const gate = Math.floor(t * 90) % 2 === 0 ? 1 : 0.35;
          l = white() * 0.5 * gate * env;
          r = white() * 0.5 * gate * env;
        } else if (sfxId === "electric_spark") {
          const cr = rng() > 0.94 ? white() * 1.4 : white() * 0.25;
          l = fL.band(cr, 3500 + 2000 * Math.sin(t * 140), 2.5, sr) * env;
          r = fR.band(cr, 4200 - 1500 * Math.cos(t * 110), 2.5, sr) * env;
        } else {
          const step = Math.floor(t * 48);
          const f = 220 + ((step * 571) % 1900);
          phase += (TAU * f) / sr;
          const sq = Math.sign(Math.sin(phase) + 0.5 * Math.sin(phase * 3.1)) * 0.45;
          l = r = sq * env;
        }
        break;
      }
      case "error_buzz": {
        const gate = t < 0.14 || (t > 0.19 && t < 0.36) ? 1 : 0;
        const s = (Math.sign(Math.sin(TAU * 130 * t)) * 0.3 + Math.sign(Math.sin(TAU * 175 * t)) * 0.25) * gate;
        l = r = fL.low(s, 1100, sr) * 0.85;
        break;
      }
      case "power_up":
      case "power_down": {
        const up = sfxId === "power_up";
        const env = Math.min(1, t / 0.01) * (1 - Math.pow(p, 2.5));
        const freq = up ? 160 * Math.pow(8, p) : 1280 * Math.pow(0.125, p);
        phase += (TAU * freq) / sr;
        const wave = Math.sin(phase) * 0.55 + Math.sin(phase * 2) * 0.2;
        l = r = wave * env;
        break;
      }
      case "radar_ping": {
        const ping = (at: number, amp: number) => {
          const dt = t - at;
          if (dt < 0) return 0;
          return Math.sin(TAU * 1760 * dt) * Math.min(1, dt / 0.005) * Math.exp(-dt * 4.2) * amp;
        };
        l = r = ping(0, 0.55) + ping(0.32, 0.22) + ping(0.64, 0.09);
        break;
      }
      case "record_scratch": {
        const env = Math.min(1, t / 0.005) * (1 - p * 0.85);
        const mod = Math.sin(t * 28) * 650 + Math.cos(t * 17) * 320;
        const freq = Math.max(80, 520 + mod);
        phase += (TAU * freq) / sr;
        const tone = Math.tanh((Math.sin(phase) + white() * 0.35) * 2.2) * 0.5;
        l = r = fL.band(tone, 1400, 1.2, sr) * env;
        break;
      }
      case "boing": {
        const env = Math.exp(-t * 4.8);
        const vib = Math.sin(TAU * 14 * t) * Math.exp(-t * 2.5) * 140;
        const freq = 210 + 180 * Math.sin(Math.min(1, t * 5) * Math.PI * 0.5) + vib;
        phase += (TAU * freq) / sr;
        l = r = Math.sin(phase) * env * 0.75;
        break;
      }
      case "slide_whistle_up":
      case "slide_whistle_down": {
        const up = sfxId === "slide_whistle_up";
        const env = Math.sin(Math.PI * p) ** 0.5;
        const freq = up ? 480 + 1850 * p * p : 2300 - 1820 * p;
        phase += (TAU * freq) / sr;
        l = r = (Math.sin(phase) * 0.55 + white() * 0.03) * env;
        break;
      }
      case "rimshot": {
        const hit = (at: number, fn: (dt: number) => number) => (t >= at ? fn(t - at) : 0);
        const ba = hit(0, (dt) => Math.sin(TAU * (180 * Math.exp(-dt * 28) + 65) * dt) * Math.exp(-dt * 20) * 0.65);
        const dum = hit(0.14, (dt) => (Math.sin(TAU * 165 * dt) * 0.5 + white() * 0.6) * Math.exp(-dt * 22) * 0.6);
        const tss = hit(0.28, (dt) => fR.band(white(), 7200, 0.8, sr) * Math.exp(-dt * 8) * 0.65);
        l = ba + dum + tss * 0.8;
        r = ba + dum + tss;
        break;
      }
      case "heartbeat": {
        const beat = (at: number, amp: number) => {
          const dt = t % 1.0 - at;
          if (dt < 0 || dt > 0.28) return 0;
          return Math.sin(TAU * (72 * Math.exp(-dt * 12) + 38) * dt) * Math.exp(-dt * 16) * amp;
        };
        l = r = beat(0.0, 0.85) + beat(0.24, 0.55);
        break;
      }
      case "clock_tick": {
        const tick = (at: number, fc: number) => {
          const dt = t % 1.0 - at;
          if (dt < 0 || dt > 0.08) return 0;
          return fL.band(white(), fc, 3.5, sr) * Math.exp(-dt * 140) * 0.85;
        };
        l = r = tick(0.0, 2600) + tick(0.5, 1950);
        break;
      }
      case "countdown_beep": {
        const env = Math.min(1, t / 0.004) * Math.exp(-t * 10);
        l = r = Math.sin(TAU * 880 * t) * env * 0.6;
        break;
      }
      case "vinyl_crackle": {
        const hiss = fL.band(nextPink(), 2600, 0.8, sr) * 0.09;
        const pop = rng() > 0.9994 ? (rng() * 2 - 1) * 0.75 : 0;
        const fade = Math.min(1, t / 0.05) * Math.min(1, (dur - t) / 0.05);
        l = (hiss + pop) * fade;
        r = (hiss * 0.95 + (rng() > 0.9994 ? (rng() * 2 - 1) * 0.7 : 0)) * fade;
        break;
      }
      case "rain": {
        const fade = Math.min(1, t / 0.15) * Math.min(1, (dur - t) / 0.15);
        const dropL = rng() > 0.9985 ? white() * 0.3 : 0;
        const dropR = rng() > 0.9985 ? white() * 0.3 : 0;
        l = (fL.band(nextPink(), 1800, 0.6, sr) * 0.35 + dropL) * fade;
        r = (fR.band(nextPink(), 2100, 0.6, sr) * 0.35 + dropR) * fade;
        break;
      }
      case "wind": {
        const fade = Math.min(1, t / 0.25) * Math.min(1, (dur - t) / 0.25);
        const swell = 0.55 + 0.45 * Math.sin(t * 1.1) * Math.cos(t * 0.43);
        l = fL.band(nextPink(), 260 + 480 * swell, 2.4, sr) * 0.42 * swell * fade;
        r = fR.band(nextPink(), 300 + 520 * swell, 2.4, sr) * 0.42 * swell * fade;
        break;
      }
      case "room_tone": {
        const fade = Math.min(1, t / 0.2) * Math.min(1, (dur - t) / 0.2);
        l = fL.low(nextBrown(), 240, sr) * 0.08 * fade;
        r = fR.low(nextBrown(), 240, sr) * 0.08 * fade;
        break;
      }
      case "pink_noise": {
        const fade = Math.min(1, t / 0.1) * Math.min(1, (dur - t) / 0.1);
        l = nextPink() * 0.28 * fade;
        r = nextPink() * 0.28 * fade;
        break;
      }
      case "brown_noise": {
        const fade = Math.min(1, t / 0.1) * Math.min(1, (dur - t) / 0.1);
        l = nextBrown() * 0.28 * fade;
        r = nextBrown() * 0.28 * fade;
        break;
      }
      default: {
        // Fallback short soft chime so unknown ids never emit NaN or silence unexpectedly.
        const env = Math.min(1, t / 0.005) * Math.exp(-t * 8);
        l = r = Math.sin(TAU * 660 * t) * env * 0.4;
      }
    }

    out[i * 2] = clamp(l, -0.98, 0.98);
    out[i * 2 + 1] = clamp(r, -0.98, 0.98);
  }
  return { samples: out, sampleRate: sr, channels: 2, durationSeconds: frames / sr };
}

/**
 * Convert an audio effect preset + optional clip pitch shift into FFmpeg `-af` filter stages
 * preserving clip duration (speed-neutral pitch shifting via `asetrate` + `aresample` + `atempo`).
 */
export function pitchShiftFilters(semitones: number, sampleRate = MIX_SAMPLE_RATE): string[] {
  if (!Number.isFinite(semitones) || Math.abs(semitones) < 1e-4) return [];
  const ratio = Math.pow(2, Math.max(-12, Math.min(12, semitones)) / 12);
  const inv = 1 / ratio;
  const out: string[] = [`asetrate=${Math.round(sampleRate * ratio)}`, `aresample=${sampleRate}`];
  // atempo accepts [0.5, 2.0]; chain if needed for +/-12 st.
  let r = inv;
  while (r > 2.0) {
    out.push("atempo=2.0");
    r /= 2.0;
  }
  while (r < 0.5) {
    out.push("atempo=0.5");
    r *= 2.0;
  }
  if (Math.abs(r - 1) > 1e-4) out.push(`atempo=${r.toFixed(6)}`);
  return out;
}

export function audioEffectFilters(fx: AudioEffectInstance, sampleRate = MIX_SAMPLE_RATE): string[] {
  const amt = Math.max(0, Math.min(1, fx.intensity / 100));
  if (amt <= 0.001) return [];
  switch (fx.effectId) {
    case "voice_deep":
      return [...pitchShiftFilters(-4 * amt, sampleRate), `equalizer=f=140:t=q:w=1:g=${(4 * amt).toFixed(1)}`];
    case "voice_chipmunk":
      return pitchShiftFilters(6 * amt, sampleRate);
    case "voice_helium":
      return [...pitchShiftFilters(9 * amt, sampleRate), `highpass=f=${Math.round(140 * amt + 40)}`];
    case "voice_monster":
      return [...pitchShiftFilters(-7 * amt, sampleRate), `equalizer=f=90:t=q:w=1:g=${(6 * amt).toFixed(1)}`, `acrusher=bits=10:mix=${(0.25 * amt).toFixed(2)}`];
    case "voice_robot":
      return [`tremolo=f=48:d=${(0.85 * amt).toFixed(2)}`, `aphaser=in_gain=0.8:out_gain=0.8:delay=2.5:decay=${(0.6 * amt).toFixed(2)}:speed=0.8`];
    case "voice_megaphone":
      return ["highpass=f=420", "lowpass=f=3200", `equalizer=f=1400:t=q:w=1.2:g=${(8 * amt).toFixed(1)}`, `acompressor=threshold=-20dB:ratio=6:attack=5:release=60:makeup=2`];
    case "voice_radio":
      return ["highpass=f=500", "lowpass=f=2800", `equalizer=f=1600:t=q:w=1.4:g=${(5 * amt).toFixed(1)}`];
    case "voice_telephone":
      return ["highpass=f=350", "lowpass=f=3100", `acompressor=threshold=-16dB:ratio=4:attack=8:release=80`];
    case "voice_cave":
      return [`aecho=0.8:0.88:120|240|380:${(0.45 * amt).toFixed(2)}|${(0.32 * amt).toFixed(2)}|${(0.22 * amt).toFixed(2)}`];
    case "reverb_hall":
      return [`aecho=0.8:0.86:55|110|190|310:${(0.36 * amt).toFixed(2)}|${(0.28 * amt).toFixed(2)}|${(0.22 * amt).toFixed(2)}|${(0.16 * amt).toFixed(2)}`];
    case "reverb_room":
      return [`aecho=0.85:0.82:24|52:${(0.26 * amt).toFixed(2)}|${(0.16 * amt).toFixed(2)}`];
    case "lofi_vinyl":
      return [`lowpass=f=${Math.round(9000 - 5200 * amt)}`, "highpass=f=120", `acrusher=bits=${Math.round(14 - 4 * amt)}:mix=${(0.35 * amt).toFixed(2)}`];
    case "underwater":
      return [`lowpass=f=${Math.round(2800 - 2200 * amt)}`, `aphaser=in_gain=0.85:out_gain=0.85:delay=3.0:decay=0.5:speed=0.4`];
    case "chorus":
      return [`chorus=0.7:0.9:50|60:0.4|0.32:0.25|0.4:2|2.3`];
    case "bass_boost":
      return [`equalizer=f=90:t=q:w=0.9:g=${(9 * amt).toFixed(1)}`, `equalizer=f=180:t=q:w=1.2:g=${(4 * amt).toFixed(1)}`];
    case "karaoke_cut":
      return [`pan=stereo|c0=c0-0.9*c1|c1=c1-0.9*c0`];
    default:
      return [];
  }
}
