import type { AudioEffectInstance, AudioElement, Keyframe, Project, Speed, VideoElement } from "../schema.js";
import { evaluateKeyframes } from "../keyframes.js";
import { isAudioKind } from "../timeline/query.js";
import { MAX_NESTING, sequenceProject } from "../timeline/sequences.js";
import { speedSegments, type SpeedSegment } from "./timeMap.js";

export interface AudioClipPlan {
  elementId: string;
  mediaId: string;
  path: string;
  /** Channel count of the source audio stream (when known). */
  sourceChannels?: number;
  role: string;
  /** Speech-like sources drive ducking of other clips. */
  isVoice: boolean;
  startSeconds: number;
  durationSeconds: number;
  sourceInSourceSeconds: number;
  sourceDurationSourceSeconds: number;
  speed: Speed;
  segments: SpeedSegment[];
  reversed: boolean;
  volume: number;
  volumeKeyframes: Keyframe[];
  fadeInSeconds: number;
  fadeOutSeconds: number;
  voiceEnhance: { enabled: boolean; reduceNoise: number; enhanceVoice: number };
  ducking: { enabled: boolean; amountDb: number; attackSeconds: number; releaseSeconds: number };
  pitchSemitones?: number;
  audioEffects?: AudioEffectInstance[];
}

/** Every audible clip on the timeline, honoring element/track mutes and detached audio. */
export function buildAudioPlan(project: Project): AudioClipPlan[] {
  return planTracks(project, 0);
}

/**
 * The part of a clip inside [from, to) of its own timeline: the cut ends drop out of the source
 * window (following its speed segments) and its keyframes and fades shift with it.
 */
export function clipToWindow(clip: AudioClipPlan, from: number, to: number): AudioClipPlan | null {
  const start = clip.startSeconds;
  const end = start + clip.durationSeconds;
  if (end <= from + 1e-6 || start >= to - 1e-6) return null;
  const head = Math.max(0, from - start);
  const tail = Math.max(0, end - to);
  if (head <= 1e-6 && tail <= 1e-6) return clip;
  const span = clip.sourceDurationSourceSeconds;
  // Playback position (0..1) at a clip-local time, walking the constant-rate segments.
  const positionAt = (local: number) => {
    let t = 0;
    for (const seg of clip.segments) {
      const len = ((seg.p1 - seg.p0) * span) / seg.rate;
      if (local <= t + len) return seg.p0 + ((local - t) * seg.rate) / span;
      t += len;
    }
    return clip.segments[clip.segments.length - 1]?.p1 ?? 1;
  };
  const pA = positionAt(head);
  const pB = positionAt(clip.durationSeconds - tail);
  if (pB - pA <= 1e-9) return null;
  const scale = (p: number) => (p - pA) / (pB - pA);
  const segments = clip.segments
    .filter((seg) => seg.p1 > pA + 1e-9 && seg.p0 < pB - 1e-9)
    .map((seg) => ({ p0: scale(Math.max(seg.p0, pA)), p1: scale(Math.min(seg.p1, pB)), rate: seg.rate }));
  const durationSeconds = clip.durationSeconds - head - tail;
  return {
    ...clip,
    startSeconds: start + head,
    durationSeconds,
    sourceInSourceSeconds: clip.reversed ? clip.sourceInSourceSeconds + (1 - pB) * span : clip.sourceInSourceSeconds + pA * span,
    sourceDurationSourceSeconds: (pB - pA) * span,
    segments,
    volumeKeyframes: clip.volumeKeyframes.length
      ? [
          { ...clip.volumeKeyframes[0], offsetSeconds: 0, value: evaluateKeyframes(clip.volumeKeyframes, head, clip.volume) },
          ...clip.volumeKeyframes.filter((k) => k.offsetSeconds > head && k.offsetSeconds < head + durationSeconds).map((k) => ({ ...k, offsetSeconds: k.offsetSeconds - head })),
        ]
      : [],
    fadeInSeconds: Math.max(0, clip.fadeInSeconds - head),
    fadeOutSeconds: Math.max(0, clip.fadeOutSeconds - tail),
  };
}

function planTracks(project: Project, depth: number): AudioClipPlan[] {
  const out: AudioClipPlan[] = [];
  for (const track of project.tracks) {
    if (track.muted) continue;
    for (const id of track.elementIds) {
      const el = project.elements[id];
      if (el?.type === "compound") {
        // The sound inside a compound clip, cut to the clip's window and moved to where it plays.
        const seq = project.sequences?.[el.sequenceId];
        if (!seq || el.muted || el.volume <= 0 || depth >= MAX_NESTING) continue;
        const from = el.sourceInSourceSeconds;
        const shift = el.start - from;
        for (const inner of planTracks(sequenceProject(project, seq), depth + 1)) {
          const cut = clipToWindow(inner, from, from + el.duration);
          if (!cut) continue;
          out.push({
            ...cut,
            elementId: `${el.id}/${cut.elementId}`,
            startSeconds: cut.startSeconds + shift,
            volume: cut.volume * el.volume,
            volumeKeyframes: cut.volumeKeyframes.map((k) => ({ ...k, value: k.value * el.volume })),
          });
        }
        continue;
      }
      if (!el || (el.type !== "video" && el.type !== "audio")) continue;
      if (el.muted || el.volume <= 0 && !el.keyframes.volume?.length) continue;
      const media = project.media[el.mediaId];
      if (!media?.hasAudio) continue;
      if (el.type === "video" && el.audioDetached) continue;
      const role = el.type === "audio" ? el.role : "video";
      const src = el as VideoElement | AudioElement;
      out.push({
        elementId: el.id,
        mediaId: el.mediaId,
        path: media.path,
        ...(media.audioChannels ? { sourceChannels: media.audioChannels } : {}),
        role,
        isVoice: role === "video" || role === "voiceover" || role === "extracted" || role === "tts",
        startSeconds: el.start,
        durationSeconds: el.duration,
        sourceInSourceSeconds: src.sourceInSourceSeconds,
        sourceDurationSourceSeconds: src.sourceDurationSourceSeconds,
        speed: src.speed,
        segments: speedSegments(src),
        reversed: src.reversed,
        volume: el.volume,
        volumeKeyframes: el.keyframes.volume ?? [],
        fadeInSeconds: el.fadeInSeconds,
        fadeOutSeconds: el.fadeOutSeconds,
        voiceEnhance: el.voiceEnhance,
        ducking: isAudioKind(track.kind) || el.type === "audio" ? el.ducking : { ...el.ducking, enabled: false },
        ...(el.pitchSemitones ? { pitchSemitones: el.pitchSemitones } : {}),
        ...(el.audioEffects?.length ? { audioEffects: el.audioEffects } : {}),
      });
    }
  }
  return out;
}

/** Linear gain of a clip at an element-local time: volume (or its keyframes) times fades. */
export function clipGainAt(clip: Pick<AudioClipPlan, "volume" | "volumeKeyframes" | "fadeInSeconds" | "fadeOutSeconds" | "durationSeconds">, localSeconds: number): number {
  let g = evaluateKeyframes(clip.volumeKeyframes, localSeconds, clip.volume);
  if (clip.fadeInSeconds > 0 && localSeconds < clip.fadeInSeconds) g *= Math.max(0, localSeconds / clip.fadeInSeconds);
  const remaining = clip.durationSeconds - localSeconds;
  if (clip.fadeOutSeconds > 0 && remaining < clip.fadeOutSeconds) g *= Math.max(0, remaining / clip.fadeOutSeconds);
  return g;
}
