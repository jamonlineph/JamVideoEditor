import type { AudioElement, Element, MulticamGroup, VideoElement } from "../schema.js";
import { EditError } from "../errors.js";
import { EPS, cleanTime } from "../units.js";
import { defaultAudioProps } from "../defaults.js";
import { assertUnlocked, requireMedia } from "../timeline/query.js";
import { attachToTrack, findOrCreateLane } from "../timeline/tracks.js";
import type { EditContext } from "./context.js";
import { addMediaToTimeline } from "./arrange.js";
import { splitElement } from "./edit.js";

export interface MulticamAngleInput {
  mediaId: string;
  /** Clock time of the file's first frame (from syncByAudio; angle 0 is usually 0). */
  offsetSeconds: number;
  label?: string;
}

export interface CreateMulticamInput {
  name?: string;
  angles: MulticamAngleInput[];
  /** The recording heard throughout. Default: the first angle that has audio. */
  audio?: { mediaId: string; offsetSeconds: number };
  /** Main-track position (default: the end). */
  index?: number;
}

/** The stretch of the shared clock that every angle and the audio cover. */
export function multicamSpan(ctx: EditContext, group: Pick<MulticamGroup, "angles" | "audio">): { from: number; to: number } {
  let from = -Infinity;
  let to = Infinity;
  for (const src of [...group.angles, group.audio]) {
    const media = requireMedia(ctx.draft, src.mediaId);
    const length = media.durationSourceSeconds ?? 0;
    from = Math.max(from, src.offsetSeconds);
    to = Math.min(to, src.offsetSeconds + length);
  }
  return { from: cleanTime(from), to: cleanTime(to) };
}

/**
 * Lay synced camera angles out as one multicam clip: the first angle on the main track (its own
 * audio muted) and the shared audio on an audio lane, both over the stretch every angle covers.
 * Switch angles with switchAngle; each switch is an ordinary cut, so effects, transitions and
 * export work as with any clip.
 */
export function createMulticam(ctx: EditContext, input: CreateMulticamInput): { groupId: string; videoElementId: string; audioElementId: string } {
  const project = ctx.draft;
  if (input.angles.length < 2) throw new EditError("INVALID_ARGUMENT", "A multicam clip needs at least two angles");
  for (const a of input.angles) {
    const media = requireMedia(project, a.mediaId);
    if (media.kind !== "video" || media.hasVideo === false) throw new EditError("UNSUPPORTED_MEDIA", `${media.name} is not a video, so it cannot be a camera angle`);
  }
  const withAudio = input.angles.find((a) => project.media[a.mediaId].hasAudio);
  const audio = input.audio ?? (withAudio ? { mediaId: withAudio.mediaId, offsetSeconds: withAudio.offsetSeconds } : undefined);
  if (!audio) throw new EditError("UNSUPPORTED_MEDIA", "None of the angles has audio; pass a separate audio recording");
  if (!requireMedia(project, audio.mediaId).hasAudio) throw new EditError("UNSUPPORTED_MEDIA", `${project.media[audio.mediaId].name} has no audio`);

  const group: MulticamGroup = {
    id: ctx.ids("mc"),
    name: input.name?.trim() || "Multicam",
    angles: input.angles.map((a, i) => ({ mediaId: a.mediaId, offsetSeconds: a.offsetSeconds, label: a.label?.trim() || `Angle ${i + 1}` })),
    audio,
  };
  const span = multicamSpan(ctx, group);
  if (span.to - span.from < 0.5) throw new EditError("INVALID_RANGE", "The angles do not overlap in time (check the sync offsets)", { span });
  project.multicams = { ...(project.multicams ?? {}), [group.id]: group };

  const first = group.angles[0];
  const video = addMediaToTimeline(ctx, project.media[first.mediaId], {
    index: input.index,
    sourceInSourceSeconds: cleanTime(span.from - first.offsetSeconds),
    sourceDurationSourceSeconds: cleanTime(span.to - span.from),
    name: `${group.name} · ${group.angles[0].label}`,
  }) as VideoElement;
  video.audioDetached = true;
  video.multicam = { groupId: group.id, angle: 0 };

  const audioMedia = project.media[audio.mediaId];
  const sound: AudioElement = {
    type: "audio",
    id: ctx.ids("el"),
    trackId: "",
    name: `${group.name} · audio`,
    start: video.start,
    duration: video.duration,
    mediaId: audioMedia.id,
    sourceInSourceSeconds: cleanTime(span.from - audio.offsetSeconds),
    sourceDurationSourceSeconds: cleanTime(span.to - span.from),
    speed: { mode: "constant", rate: 1 },
    reversed: false,
    ...defaultAudioProps(),
    keyframes: {},
    role: "extracted",
  };
  project.elements[sound.id] = sound;
  const lane = findOrCreateLane(ctx, "audio", sound.start, sound.start + sound.duration, { excludeId: sound.id });
  attachToTrack(project, sound, lane);
  ctx.positioned.add(sound.id);
  ctx.created.push(sound.id);
  ctx.touch(video.id, sound.id);
  return { groupId: group.id, videoElementId: video.id, audioElementId: sound.id };
}

function requireMulticamClip(ctx: EditContext, el: Element): asserts el is VideoElement & { multicam: NonNullable<VideoElement["multicam"]> } {
  if (el.type !== "video" || !el.multicam) throw new EditError("INVALID_ELEMENT_TYPE", `${el.id} is not part of a multicam clip`);
  if (!ctx.draft.multicams?.[el.multicam.groupId]) throw new EditError("INVALID_ARGUMENT", `Multicam group ${el.multicam.groupId} no longer exists`);
}

/** Point a multicam piece at another angle, keeping its place on the shared clock. */
function showAngle(ctx: EditContext, el: VideoElement, group: MulticamGroup, angle: number) {
  const current = group.angles[el.multicam!.angle];
  const next = group.angles[angle];
  if (el.speed.mode !== "constant" || el.speed.rate !== 1 || el.reversed) throw new EditError("INVALID_ARGUMENT", "Angles can only be switched on clips at normal speed, not reversed");
  const clock = el.sourceInSourceSeconds + current.offsetSeconds;
  const sourceIn = cleanTime(clock - next.offsetSeconds);
  const length = ctx.draft.media[next.mediaId].durationSourceSeconds ?? 0;
  if (sourceIn < -EPS || sourceIn + el.sourceDurationSourceSeconds > length + EPS) {
    throw new EditError("INVALID_RANGE", `${next.label} was not recording for all of this part of the clip`);
  }
  el.mediaId = next.mediaId;
  el.sourceInSourceSeconds = Math.max(0, sourceIn);
  el.multicam = { groupId: group.id, angle };
  el.name = `${group.name} · ${next.label}`;
  // Both were made from the previous angle's file.
  delete el.stabilization;
  delete el.smooth;
  el.reverseStatus = "none";
  ctx.touch(el.id);
}

/**
 * Cut to another camera angle at `time` (timeline seconds), until `until` or the end of the piece.
 * At a piece's start the whole piece switches. Returns the ids of the pieces that now show `angle`.
 */
export function switchAngle(ctx: EditContext, el: Element, angle: number, time: number, until?: number): string[] {
  requireMulticamClip(ctx, el);
  assertUnlocked(ctx.draft, el);
  const group = ctx.draft.multicams![el.multicam.groupId];
  if (!Number.isInteger(angle) || angle < 0 || angle >= group.angles.length) {
    throw new EditError("INVALID_ARGUMENT", `Angle ${angle + 1} does not exist; this multicam has ${group.angles.length}`, { angles: group.angles.map((a, i) => ({ angle: i, label: a.label })) });
  }
  if (time < el.start - EPS || time > el.start + el.duration - EPS) throw new EditError("INVALID_RANGE", `Time ${time}s is outside ${el.id}`);
  let target: Element = el;
  if (time > el.start + EPS) {
    const right = splitElement(ctx, el, time);
    if (!right) throw new EditError("INVALID_RANGE", "Too close to the start or end of the clip to cut there");
    target = right;
  }
  if (until !== undefined && until < target.start + target.duration - EPS && until > target.start + EPS) splitElement(ctx, target, until);
  showAngle(ctx, target as VideoElement, group, angle);
  return [target.id];
}
