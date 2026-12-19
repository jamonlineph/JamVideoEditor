import { mainTrack, sequenceUsers, type Element, type Project } from "@jamcut/core";
import { useSyncExternalStore } from "react";
import { EditorIcon } from "../EditorIcon.js";
import { t } from "../i18n.js";
import { live } from "../live.js";
import { cutToAngle } from "../multicam.js";
import { openCompoundSequence, ui } from "../uiStore.js";
import { openPanel, run } from "./controls.js";

// The strips above a clip's panels: what a compound clip holds, a multicam clip's angles, and the header actions.

/** What a compound clip holds, and the way back to its clips. */
export function CompoundStrip({ el, project }: { el: Extract<Element, { type: "compound" }>; project: Project }) {
  const seq = project.sequences?.[el.sequenceId];
  if (!seq) return null;
  const count = Object.keys(seq.elements).length;
  const others = sequenceUsers(project, seq.id).length - 1;
  return (
    <div className="angle-strip compound-strip">
      <div className="angle-strip-title">
        <EditorIcon name="layers" /> Compound clip
      </div>
      <div className="compound-strip-row">
        <span className="muted small">
          {count} {count === 1 ? "clip" : "clips"} inside{others > 0 ? ` · shared with ${others} other${others === 1 ? "" : "s"}` : ""}
        </span>
        <div className="row">
          <button className="primary icon-btn" title={t("Open this compound clip in the timeline to edit it in place")} onClick={() => openCompoundSequence({ sequenceId: el.sequenceId, elementId: el.id, name: el.name ?? seq.name })}>
            <EditorIcon name="edit" size={14} /><span>{t("Edit inside")}</span>
          </button>
          <button title={t("Put the clips inside back on the timeline")} onClick={() => void breakApart(el.id)}>{t("Break apart")}</button>
        </div>
      </div>
    </div>
  );
}

async function breakApart(elementId: string) {
  const r = await live.run<{ elementIds: string[] }>("breakApartCompoundClip", { elementId });
  if (r?.elementIds.length) void live.call("setSelection", { elementIds: r.elementIds }).catch(() => {});
}

export async function groupIntoCompound(elementIds: string[]) {
  const r = await live.run<{ elementId: string }>("createCompoundClip", { elementIds });
  if (r) void live.call("setSelection", { elementIds: [r.elementId] }).catch(() => {});
}

/** Camera angles of a multicam clip: click (or press 1-9) to cut to one at the playhead. */
export function AngleStrip({ el, project }: { el: Extract<Element, { type: "video" }>; project: Project }) {
  const group = project.multicams?.[el.multicam!.groupId];
  if (!group) return null;
  return (
    <div className="angle-strip" role="group" aria-label={`Camera angles of ${group.name}`}>
      <div className="angle-strip-title">
        <EditorIcon name="camera" /> Multicam · {group.name}
      </div>
      <div className="angle-buttons">
        {group.angles.map((a, i) => (
          <button
            key={a.mediaId}
            className={i === el.multicam!.angle ? "on" : ""}
            aria-pressed={i === el.multicam!.angle}
            title={`Cut to ${a.label} at the playhead${i < 9 ? ` (${i + 1})` : ""}`}
            onClick={() => void cutToAngle(i, el)}
          >
            <span className="angle-key">{i + 1}</span>
            <span className="angle-label">{a.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ClipActions({ el }: { el: Element }) {
  const elementId = el.id;
  // Re-renders only when "the playhead is inside this clip" changes, not on every frame.
  const canSplit = useSyncExternalStore(ui.subscribe, () => {
    const { playhead } = ui.get();
    return playhead > el.start && playhead < el.start + el.duration;
  });
  const canFreeze = useSyncExternalStore(ui.subscribe, () => {
    const { playhead } = ui.get();
    return playhead >= el.start - 1e-3 && playhead <= el.start + el.duration + 1e-3;
  });
  return (
    <div className="inspector-actions" role="toolbar" aria-label={t("Clip actions")}>
      <button className="icon ghost" title={t("Split at playhead")} aria-label={t("Split at playhead")} disabled={!canSplit} onClick={() => run("split", { elementId, time: ui.get().playhead })}><EditorIcon name="split" /></button>
      <button className="icon ghost" title={t("Duplicate")} aria-label={t("Duplicate")} onClick={() => run("duplicate", { elementId })}><EditorIcon name="copy" /></button>
      {el.type === "video" && live.state.project && el.trackId === mainTrack(live.state.project).id && <button className="icon ghost" title={t("Freeze frame: hold the frame at the playhead for 2 s")} aria-label={t("Freeze frame")} disabled={!canFreeze} onClick={() => run("freezeFrame", { elementId, atSeconds: ui.get().playhead })}><EditorIcon name="freeze" /></button>}
      {(el.type === "video" || el.type === "image" || el.type === "audio") && <button className="icon ghost" title={t("Replace media")} aria-label={t("Replace media")} onClick={() => openPanel(el.type, "replace")}><EditorIcon name="replace" /></button>}
      <button className="icon ghost danger" title={t("Delete")} aria-label={t("Delete")} onClick={() => run("delete", { elementIds: [elementId] })}><EditorIcon name="delete" /></button>
    </div>
  );
}
