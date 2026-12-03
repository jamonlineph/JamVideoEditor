import type { CompoundElement, Element, Project, Sequence } from "../schema.js";
import { EditError } from "../errors.js";

/** Deepest nesting drawn or mixed; deeper compound clips are skipped (and validation flags cycles). */
export const MAX_NESTING = 8;

export function requireSequence(project: Project, id: string): Sequence {
  const seq = project.sequences?.[id];
  if (!seq) throw new EditError("ELEMENT_NOT_FOUND", `No nested sequence with id "${id}"`);
  return seq;
}

/**
 * A sequence seen as a project (its tracks, elements and transitions; everything else shared), so
 * scene evaluation and the audio plan run on it unchanged.
 */
export function sequenceProject(project: Project, seq: Sequence): Project {
  return { ...project, tracks: seq.tracks, elements: seq.elements, transitions: seq.transitions };
}

/** Compound clips showing a sequence, on the timeline or inside other sequences. */
export function sequenceUsers(project: Project, sequenceId: string): CompoundElement[] {
  const all = [project.elements, ...Object.values(project.sequences ?? {}).map((s) => s.elements)];
  return all.flatMap((els) => Object.values(els).filter((e): e is CompoundElement => e.type === "compound" && e.sequenceId === sequenceId));
}

/** Sequences reachable from `sequenceId` through compound clips (cycle detection). */
export function nestedSequenceIds(project: Project, sequenceId: string, seen = new Set<string>()): Set<string> {
  const seq = project.sequences?.[sequenceId];
  if (!seq) return seen;
  for (const el of Object.values(seq.elements)) {
    if (el.type !== "compound" || seen.has(el.sequenceId)) continue;
    seen.add(el.sequenceId);
    nestedSequenceIds(project, el.sequenceId, seen);
  }
  return seen;
}

/** Elements on the timeline and inside every nested sequence (for media, font and LUT use). */
export function allElements(project: Project): Element[] {
  const out = Object.values(project.elements);
  for (const seq of Object.values(project.sequences ?? {})) out.push(...Object.values(seq.elements));
  return out;
}
