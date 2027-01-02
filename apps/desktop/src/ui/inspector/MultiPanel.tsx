import { isLocked, type Project } from "@jamcut/core";
import { TextStylePanel } from "../TextStylePanel.js";
import { t } from "../i18n.js";
import { live } from "../live.js";
import { ui } from "../uiStore.js";
import { groupIntoCompound } from "./ClipStrips.js";
import { AlignButtons } from "./AlignButtons.js";
import { run, Slider, Title } from "./controls.js";

// The inspector with several clips selected: shared actions, batch controls, compound clips and multicam.

export function MultiPanel({ project, ids }: { project: Project; ids: string[] }) {
  const media = ids.filter((id) => ["video", "image"].includes(project.elements[id]?.type));
  const videos = ids.filter((id) => project.elements[id]?.type === "video");
  // Locked clips and clips on locked tracks stay as they are; including one would refuse the change for all of them.
  const locked = new Set(ids.filter((id) => project.elements[id] && isLocked(project, project.elements[id])));
  const audioCapable = ids.filter((id) => ["video", "audio"].includes(project.elements[id]?.type) && !locked.has(id));
  const visual = ids.filter((id) => project.elements[id] && "opacity" in project.elements[id] && !locked.has(id));
  const placed = visual.filter((id) => "transform" in project.elements[id]);
  const oneGroup = !!project.elements[ids[0]]?.groupId && ids.every((id) => project.elements[id]?.groupId === project.elements[ids[0]].groupId);
  const grouping = ids.filter((id) => project.elements[id]);
  const selectedCaption = project.elements[ids[0]];
  const allSelectedAreCaptions = selectedCaption?.type === "caption" && ids.every((id) => project.elements[id]?.type === "caption");
  const anyUnmuted = audioCapable.some((id) => {
    const e = project.elements[id];
    return e && (e.type === "video" || e.type === "audio") && !e.muted;
  });
  return (
    <div className="inspector">
      <div className="head">
        <div className="kind">{t("Selection")}</div>
        <div style={{ fontWeight: 600, marginTop: 2 }}>{ids.length} items</div>
      </div>
      <div className="pane">
        {allSelectedAreCaptions && <TextStylePanel element={selectedCaption} selectedIds={ids} captionIds={Object.values(project.elements).filter((item) => item.type === "caption").map((item) => item.id)} />}
        {visual.length > 0 && (
          <Slider
            label={t("Opacity")}
            value={1}
            min={0}
            max={1}
            reset={1}
            format={(v) => `${Math.round(v * 100)}%`}
            onCommit={(v) => run("setOpacity", { elementIds: visual, opacity: v })}
          />
        )}
        {audioCapable.length > 0 && (
          <div className="row" style={{ marginBottom: 10 }}>
            <button onClick={() => run("setSound", { elementIds: audioCapable, muted: anyUnmuted })}>
              {anyUnmuted ? t("Mute all") : t("Unmute all")}
            </button>
          </div>
        )}
        {placed.length > 0 && <><Title>{t("Align")}</Title><AlignButtons ids={placed} /></>}
        <div className="row" style={{ flexWrap: "wrap", marginTop: 10 }}>
          {!oneGroup && <button title={t("Select, move and delete these clips together")} onClick={() => run("groupClips", { elementIds: ids })}>{t("Group")}</button>}
          {ids.some((id) => project.elements[id]?.groupId) && <button onClick={() => run("ungroupClips", { elementIds: ids })}>{t("Ungroup")}</button>}
          {ids.some((id) => !project.elements[id]?.locked) && <button onClick={() => run("setClipLock", { elementIds: ids, locked: true })}>{t("Lock")}</button>}
          {ids.some((id) => project.elements[id]?.locked) && <button onClick={() => run("setClipLock", { elementIds: ids, locked: false })}>{t("Unlock")}</button>}
          <button onClick={() => run("splitAt", { times: [ui.get().playhead], elementIds: ids })}>{t("Split at playhead")}</button>
          {media.length === 2 && <button onClick={() => run("splitScreen", { elementIds: media })}>{t("Split screen")}</button>}
          {grouping.length === ids.length && <button title={t("Group these clips into one compound clip you can move, trim, grade and reuse as one")} onClick={() => void groupIntoCompound(ids)}>{t("Group into compound clip")}</button>}
          {videos.length >= 2 && videos.length <= 16 && <button title={t("Sync these clips by their sound and make one multicam clip you can cut between")} onClick={() => void createMulticamFrom(videos)}>{t("Create multicam")}</button>}
          <button onClick={() => run("delete", { elementIds: ids })}>{t("Delete")}</button>
        </div>
      </div>
    </div>
  );
}

async function createMulticamFrom(elementIds: string[]) {
  live.toast("info", "Syncing the angles by sound…");
  const r = await live.run<{ status: string; error?: { message: string }; result?: { videoElementId: string; warnings?: string[] } }>("createMulticam", { elementIds, waitSeconds: 600 });
  if (!r) return;
  if (r.status === "failed") return live.toast("error", r.error?.message ?? "Could not make a multicam clip");
  if (r.status !== "done" || !r.result) return;
  if (r.result.warnings?.length) live.toast("info", r.result.warnings[0]);
  else live.toast("info", "Multicam ready: press 1-9 to cut between angles");
  void live.call("setSelection", { elementIds: [r.result.videoElementId] }).catch(() => {});
}
