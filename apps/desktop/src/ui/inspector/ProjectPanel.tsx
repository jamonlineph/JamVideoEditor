import { ASPECT_RATIOS, FRAME_RATES, STARTER_TEMPLATES, mainTrack, type Project } from "@jamcut/core";
import { useEffect, useState } from "react";
import { EditorIcon } from "../EditorIcon.js";
import { SpeakersPanel } from "../SpeakersPanel.js";
import { t } from "../i18n.js";
import { live, useFeatures, useLive } from "../live.js";
import { setActiveJob } from "../uiStore.js";
import { type Args, run, Select, ColorField, Toggle, Title } from "./controls.js";

// The inspector with nothing selected: canvas, ripple, brief, speakers and transcript edits.

export function ProjectPanel({ project }: { project: Project }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [brief, setBrief] = useState(project.brief);
  useEffect(() => setBrief(project.brief), [project.brief]);
  return (
    <div className="inspector">
      <div className="head">
        <div className="inspector-heading"><EditorIcon name="inspector" /> {t("Inspector")}</div>
      </div>
      {!settingsOpen ? <div className="inspector-empty">
        <EditorIcon name="timeline" />
        <strong>{t("Select a clip")}</strong>
        <button className="ghost" onClick={() => setSettingsOpen(true)}>{t("Project settings")}</button>
      </div> : <>
      <div className="pane">
        <button className="ghost inspector-back" onClick={() => setSettingsOpen(false)}><EditorIcon name="back" /> {t("Project settings")}</button>
        <Title>{t("Canvas")}</Title>
        <Select label={t("Aspect")} value={project.canvas.aspectRatio} options={[...ASPECT_RATIOS]} onChange={(v) => run("setCanvas", { aspectRatio: v })} />
        <Select label={t("Resolution")} value={project.canvas.resolution} options={["720p", "1080p", "4K"]} onChange={(v) => run("setCanvas", { resolution: v })} />
        <Select label={t("Frame rate")} value={String(project.canvas.fps)} options={FRAME_RATES.map(String)} onChange={(v) => run("setCanvas", { fps: Number(v) })} />
        <ColorField label={t("Background")} value={project.canvas.backgroundColor} onChange={(v) => run("setCanvas", { backgroundColor: v })} />
        <Toggle label={t("Blurred background fill")} value={Boolean(project.canvas.backgroundBlur)} onChange={(v) => run("setCanvas", { backgroundBlur: v })} />
        <Title>{t("Smart tools")}</Title>
        <div className="row" style={{ flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
          <button onClick={() => run("autoPunchIn", {})}>{t("Auto punch-in")}</button>
          <button onClick={() => run("beatSyncCuts", { addTransitions: false })}>{t("Beat-sync cuts")}</button>
        </div>
        <Title>{t("Starter templates")}</Title>
        <div className="row" style={{ flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
          {STARTER_TEMPLATES.map((tpl) => (
            <button key={tpl.id} title={tpl.description} onClick={() => run("applyStarterTemplate", { templateId: tpl.id })}>
              {tpl.name}
            </button>
          ))}
        </div>
        <Title>{t("Timeline")}</Title>
        <Select label={t("Beat markers")} value={project.beatDensity} options={["off", "lowest", "low", "medium", "high", "extreme"]} onChange={(v) => run("setBeatDensity", { density: v })} />
        <Title>{t("Brief")}</Title>
        <textarea rows={5} style={{ width: "100%" }} placeholder={t("What this video is for (agents read this)")} value={brief} onChange={(e) => setBrief(e.target.value)} onBlur={() => brief !== project.brief && run("setBrief", { brief })} />
        <TranscriptActions />
        <SpeakersPanel />
      </div>
      </>}
    </div>
  );
}

type EditResult = { results?: { op: string; removedSeconds?: number; pauses?: number }[]; notes?: string[]; status?: string; error?: { message: string }; result?: { results?: { op: string; removedSeconds?: number }[] } };

/** Transcript-driven clean-up. Long jobs show progress and report what they did (or why they could not). */
function TranscriptActions() {
  const features = useFeatures();
  const [busy, setBusy] = useState<string | null>(null);
  const hasMain = mainTrack(useLive().project!).elementIds.length > 0;
  const summarize = (results: { op: string; removedSeconds?: number }[] | undefined) => {
    const removed = (results ?? []).reduce((s, r) => s + (r.removedSeconds ?? 0), 0);
    return removed > 0 ? `Removed ${removed.toFixed(1)} s` : "Nothing to remove";
  };
  const go = async (label: string, tool: string, args: Args) => {
    if (busy) return;
    if (!hasMain) return live.toast("info", "Add a clip to the main track first");
    setBusy(label);
    setActiveJob("transcript", { label, progress: -1, kind: "edit" });
    try {
      const r = await live.call<EditResult>(tool, args);
      if (r.status === "failed") live.toast("error", r.error?.message ?? `${label} failed`);
      else if (r.status === "running") live.toast("info", `${label} is still running in the background`);
      else live.toast("info", `${label}: ${summarize(r.results ?? r.result?.results)}`);
      for (const note of r.notes ?? []) if (/audio \(no transcript/.test(note)) live.toast("info", "Found the silences from the audio (no transcript needed)");
    } catch (e) {
      live.toast("error", (e as Error).message);
    } finally {
      setBusy(null);
      setActiveJob("transcript", null);
    }
  };
  const words = !features || features.transcription;
  return (
    <>
      <Title>{t("Transcript edits")}</Title>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button disabled={!!busy} onClick={() => void go("Remove silences", "edit", { ops: [{ op: "remove_silences" }] })}>
          {t("Remove silences")}
        </button>
        <button disabled={!!busy || !words} onClick={() => void go("Remove fillers", "edit", { ops: [{ op: "remove_fillers" }] })}>
          {t("Remove fillers")}
        </button>
        <button disabled={!!busy || !words} onClick={() => void go("Remove retakes", "edit", { ops: [{ op: "remove_retakes" }] })}>
          {t("Remove retakes")}
        </button>
        <button className="primary" disabled={!!busy || !words} onClick={() => void go("Auto edit", "auto_edit", { wait_seconds: 1800 })}>
          {t("Auto edit")}
        </button>
      </div>
      {busy && <div className="muted small" style={{ marginTop: 6 }}>{busy}… (transcribing first if needed)</div>}
      {!words && (
        <div className="muted small" style={{ marginTop: 6 }}>
          {t("Fillers, retakes, captions and auto edit need transcription (whisper.cpp or the built-in ONNX Whisper model), which is not available on this device. Remove silences still works: it finds the pauses in the audio.")}
        </div>
      )}
    </>
  );
}
