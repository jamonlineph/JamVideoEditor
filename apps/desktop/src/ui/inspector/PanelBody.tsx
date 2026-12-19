import {
  ADJUST_PRESETS,
  AUDIO_EFFECTS_CATALOG,
  CLIP_ANIMATIONS_CATALOG,
  COLOR_GRADE_KEYS,
  EFFECTS_CATALOG,
  FILTERS_CATALOG,
  LUTS_CATALOG,
  MASK_TYPES_CATALOG,
  SPEED_PRESETS,
  SPLIT_SCREEN_LAYOUTS,
  TEXT_ANIMATIONS,
  TRANSITIONS_CATALOG,
  WHEELS,
  type Element,
  type KeyframeProperty,
  type Project,
} from "@jamcut/core";
import { ipcRenderer } from "electron";
import { TextStylePanel } from "../TextStylePanel.js";
import { t } from "../i18n.js";
import { live, useFeatures } from "../live.js";
import { ui } from "../uiStore.js";
import { useState } from "react";
import { EditorIcon } from "../EditorIcon.js";
import { HslPanel, CurvesPanel, ColorWheel } from "./ColorPanels.js";
import { EffectsPanel } from "./EffectsPanel.js";
import { KeyframesPanel } from "./KeyframesPanel.js";
import { StabilizePanel } from "./StabilizePanel.js";
import { TextEdit, TtsPanel, CaptionWords } from "./TextPanels.js";
import {
  type Args,
  run,
  db,
  Slider,
  Toggle,
  Select,
  Tiles,
  PreviewTiles,
  Title,
  propAt,
  Unavailable,
} from "./controls.js";

// The controls of one tool panel for the selected clip.

export function PanelBody({ id, el, project, playhead, onMain }: { id: string; el: Element; project: Project; playhead: number; onMain: boolean }) {
  const features = useFeatures();
  const noVision = !!features && !features.vision;
  const elementId = el.id;
  const call = (tool: string, args: Args = {}) => run(tool, { elementId, ...args });
  const isKeyframed = (prop: KeyframeProperty) => Boolean(el.keyframes?.[prop]?.length);
  const addKf = (prop: KeyframeProperty, fallback: number) => () => {
    const time = ui.get().playhead;
    call("setTransformKeyframe", { property: prop, time, value: propAt(el, prop, fallback, time) });
  };
  const clearDraft = () => {
    if (ui.get().inspectorDraft) ui.set({ inspectorDraft: null });
  };

  switch (id) {
    case "transform": {
      if (!("transform" in el)) return null;
      const tr = el.transform;
      const x = propAt(el, "x", tr.x, playhead);
      const y = propAt(el, "y", tr.y, playhead);
      const sc = propAt(el, "scale", tr.scale, playhead);
      const rot = propAt(el, "rotationDegrees", tr.rotationDegrees, playhead);
      const set = (prop: KeyframeProperty, v: number) => call("setTransform", { [prop]: v, ...(isKeyframed(prop) ? { time: ui.get().playhead } : {}) });
      const previewTr = (patch: Partial<{ x: number; y: number; scale: number; rotationDegrees: number }>) => ui.set({ inspectorDraft: { kind: "transform", elementId, patch } });
      return (
        <>
          <Slider reset={0.5} label={t("Position X")} value={x} min={-0.5} max={1.5} onPreview={(v) => previewTr({ x: v })} onCancel={clearDraft} onCommit={(v) => set("x", v)} keyframed={isKeyframed("x")} onKeyframe={addKf("x", tr.x)} />
          <Slider reset={0.5} label={t("Position Y")} value={y} min={-0.5} max={1.5} onPreview={(v) => previewTr({ y: v })} onCancel={clearDraft} onCommit={(v) => set("y", v)} keyframed={isKeyframed("y")} onKeyframe={addKf("y", tr.y)} />
          <Slider reset={1} label={t("Scale")} value={sc} min={0.05} max={5} format={(v) => `${Math.round(v * 100)}%`} onPreview={(v) => previewTr({ scale: v })} onCancel={clearDraft} onCommit={(v) => set("scale", v)} keyframed={isKeyframed("scale")} onKeyframe={addKf("scale", tr.scale)} />
          <Slider label={t("Rotation")} value={rot} min={-180} max={180} step={1} format={(v) => `${Math.round(v)}°`} onPreview={(v) => previewTr({ rotationDegrees: v })} onCancel={clearDraft} onCommit={(v) => set("rotationDegrees", v)} keyframed={isKeyframed("rotationDegrees")} onKeyframe={addKf("rotationDegrees", tr.rotationDegrees)} />
          {(el.type === "video" || el.type === "image") && <Select label={t("Fit")} value={tr.fit} options={["cover", "contain"]} onChange={(v) => call("setTransform", { fit: v })} />}
          {el.type === "text" && (
            <div className="row" style={{ flexWrap: "wrap", marginTop: 8 }}>
              {["top", "upperThird", "center", "lowerThird", "bottom"].map((p) => (
                <button key={p} onClick={() => call("setTextPosition", { preset: p })}>
                  {p.replace(/([A-Z])/g, " $1").toLowerCase()}
                </button>
              ))}
            </div>
          )}
          <div className="row" style={{ marginTop: 10 }}>
            <button onClick={() => call("setTransform", { x: 0.5, y: 0.5, scale: 1, rotationDegrees: 0 })}>{t("Reset")}</button>
          </div>
        </>
      );
    }
    case "crop": {
      if (el.type !== "video" && el.type !== "image") return null;
      const c = el.crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
      const set = (k: keyof typeof c, v: number) => call("setCrop", { ...c, [k]: v });
      return (
        <>
          {(["left", "top", "right", "bottom"] as const).map((k) => (
            <Slider key={k} label={k[0].toUpperCase() + k.slice(1)} value={c[k]} min={0} max={0.9} format={(v) => `${Math.round(v * 100)}%`} onCommit={(v) => set(k, v)} />
          ))}
          <div className="row" style={{ marginTop: 8 }}>
            <button onClick={() => ui.set({ cropping: el.id })} title={t("Drag the edges and corners on the preview (or double-click the clip)")}>{t("Crop on preview")}</button>
            <button onClick={() => call("clearCrop")}>{t("Clear crop")}</button>
          </div>
        </>
      );
    }
    case "mask": {
      if (!("mask" in el)) return null;
      const m = el.mask;
      const set = (patch: Args) => call("setMask", patch);
      return (
        <>
          <Select label={t("Shape")} value={m.type} options={MASK_TYPES_CATALOG.map((mk) => [mk.id, mk.name] as [string, string])} onChange={(v) => set({ type: v })} />
          {m.type !== "none" && (
            <>
              <Slider reset={0.5} label={t("Center X")} value={m.centerX} min={0} max={1} onCommit={(v) => set({ centerX: v })} />
              <Slider reset={0.5} label={t("Center Y")} value={m.centerY} min={0} max={1} onCommit={(v) => set({ centerY: v })} />
              <Slider reset={0.6} label={t("Width")} value={m.sizeW} min={0} max={1.5} onCommit={(v) => set({ sizeW: v })} />
              <Slider reset={0.6} label={t("Height")} value={m.sizeH} min={0} max={1.5} onCommit={(v) => set({ sizeH: v })} />
              <Slider label={t("Rotation")} value={m.rotation} min={-180} max={180} step={1} onCommit={(v) => set({ rotation: v })} />
              <Slider label={t("Feather")} value={m.feather} min={0} max={1} onCommit={(v) => set({ feather: v })} />
              <Slider label={t("Corners")} value={m.cornerRadius} min={0} max={1} onCommit={(v) => set({ cornerRadius: v })} />
              <Toggle label={t("Invert")} value={m.invert} onChange={(v) => set({ invert: v })} />
            </>
          )}
        </>
      );
    }
    case "flip":
      if (el.type !== "video" && el.type !== "image") return null;
      return (
        <>
          <Toggle label={t("Horizontal")} value={el.flip.horizontal} onChange={(v) => call("setFlip", { horizontal: v })} />
          <Toggle label={t("Vertical")} value={el.flip.vertical} onChange={(v) => call("setFlip", { vertical: v })} />
        </>
      );
    case "opacity": {
      if (!("opacity" in el)) return null;
      const o = propAt(el, "opacity", el.opacity, playhead);
      return <Slider reset={1} label={t("Opacity")} value={o} min={0} max={1} format={(v) => `${Math.round(v * 100)}%`} onPreview={(v) => ui.set({ inspectorDraft: { kind: "opacity", elementId, value: v } })} onCancel={clearDraft} onCommit={(v) => (isKeyframed("opacity") ? call("setTransformKeyframe", { property: "opacity", time: ui.get().playhead, value: v }) : call("setOpacity", { opacity: v }))} keyframed={isKeyframed("opacity")} onKeyframe={addKf("opacity", el.opacity)} />;
    }
    case "blend":
      if (!("blendMode" in el)) return null;
      return <Select label={t("Blend mode")} value={el.blendMode} options={["normal", "multiply", "screen", "overlay", "darken", "lighten", "colorDodge", "colorBurn", "softLight", "hardLight", "difference", "add"]} onChange={(v) => call("setBlendMode", { blendMode: v })} />;
    case "splitScreen":
      return (
        <>
          <div className="muted small">{t("Pick a split-screen layout (uses this clip and duplicates or selected peers).")}</div>
          <div className="tiles" style={{ marginTop: 8 }}>
            {SPLIT_SCREEN_LAYOUTS.map((l) => (
              <button key={l.id} className="tile" onClick={() => run("splitScreen", { elementIds: [elementId], layout: l.id, background: "blur" })}>
                <span style={{ fontWeight: 700, fontSize: 11 }}>{l.name}</span>
                <span className="label">{l.data.panels}p</span>
              </button>
            ))}
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <button onClick={() => run("splitScreen", { elementIds: [elementId], layout: "stack2", background: "solid" })}>{t("Stack (solid)")}</button>
          </div>
        </>
      );
    case "clipAnimation": {
      if (!("clipAnimation" in el)) return null;
      const anim = el.clipAnimation ?? {};
      return (
        <>
          {(["in", "out", "combo"] as const).map((slot) => {
            const cur = anim[slot];
            const label = slot === "in" ? "In" : slot === "out" ? "Out" : "Combo";
            return (
              <div key={slot} style={{ marginBottom: 8 }}>
                <Select
                  label={label}
                  value={cur?.id ?? "none"}
                  options={[["none", "None"], ...CLIP_ANIMATIONS_CATALOG.filter((a) => a.data.slot === slot).map((a) => [a.id, a.name] as [string, string])]}
                  onChange={(v) => call("setClipAnimation", { [slot]: v === "none" ? null : { id: v } })}
                />
                {cur && (
                  <Slider
                    label={t("Duration")}
                    value={cur.durationSeconds}
                    min={0.1}
                    max={slot === "combo" ? 6 : 3}
                    step={0.05}
                    format={(v) => `${v.toFixed(2)}s`}
                    onCommit={(v) => call("setClipAnimation", { [slot]: { id: cur.id, durationSeconds: v } })}
                  />
                )}
              </div>
            );
          })}
        </>
      );
    }
    case "autoReframe":
      return (
        <>
          <Unavailable features={features} need="vision" />
          <div className="muted small">{t("Tracks faces and people to keep them in frame for the project aspect.")}</div>
          <div className="row" style={{ marginTop: 8, flexWrap: "wrap" }}>
            <button className="primary" disabled={noVision} onClick={() => run("autoReframe", { elementIds: [elementId], mode: "follow" })}>
              {t("Follow subject")}
            </button>
            <button disabled={noVision} onClick={() => run("autoReframe", { elementIds: [elementId], mode: "static" })}>{t("Static")}</button>
            <button disabled={noVision} onClick={() => run("autoReframe", { elementIds: [elementId], splitTwoSpeakers: true })}>{t("Two speakers")}</button>
          </div>
        </>
      );
    case "stabilize":
      return el.type === "video" ? <StabilizePanel el={el} /> : null;
    case "speed": {
      if (el.type !== "video" && el.type !== "audio") return null;
      const rate = el.speed.mode === "constant" ? el.speed.rate : 1;
      return (
        <>
          <Slider reset={1} label={t("Speed")} value={rate} min={0.1} max={10} step={0.05} format={(v) => `${v.toFixed(2)}×`} onCommit={(v) => call("setSpeed", { rate: v })} />
          <div className="row" style={{ flexWrap: "wrap" }}>
            {[0.5, 1, 1.5, 2, 4].map((r) => (
              <button key={r} className={rate === r && el.speed.mode === "constant" ? "on" : ""} onClick={() => call("setSpeed", { rate: r })}>
                {r}×
              </button>
            ))}
          </div>
        </>
      );
    }
    case "speedCurve":
      if (el.type !== "video" && el.type !== "audio") return null;
      return (
        <Tiles
          items={[{ id: "none", name: "None" }, ...SPEED_PRESETS.map((p) => ({ id: p, name: p.replace("_", " ").toLowerCase() }))]}
          active={el.speed.mode === "curve" ? (el.speed as { preset?: string }).preset ?? "custom" : "none"}
          onPick={(p) => (p === "none" ? call("setSpeed", { rate: 1 }) : call("setSpeedCurve", { preset: p }))}
        />
      );
    case "reverse":
      if (el.type !== "video" && el.type !== "audio") return null;
      return (
        <>
          <Toggle label={t("Reverse")} value={el.reversed} onChange={(v) => call("setReversed", { reversed: v })} />
          {el.type === "video" && el.reverseStatus === "pending" && <div className="muted small">{t("Preparing reversed media…")}</div>}
        </>
      );
    case "replace":
      return (
        <button
          onClick={() =>
            void ipcRenderer.invoke("pick-files", { multi: false }).then((f: string[]) => {
              if (f[0]) call("replaceElementMedia", { path: f[0] });
            })
          }
        >
          {t("Replace media…")}
        </button>
      );
    case "keyframeEasing":
      return <KeyframesPanel el={el} playhead={playhead} />;
    case "volume": {
      if (el.type !== "video" && el.type !== "audio") return null;
      return <VolumePanel el={el} call={call} />;
    }
    case "voiceEnhance":
    case "noiseReduction": {
      if (el.type !== "video" && el.type !== "audio") return null;
      const ve = el.voiceEnhance;
      return (
        <>
          <Toggle label={t("Enabled")} value={ve.enabled} onChange={(v) => call("setVoiceEnhance", { enabled: v })} />
          <Slider label={t("Reduce noise")} value={ve.reduceNoise} min={0} max={100} step={1} onCommit={(v) => call("setVoiceEnhance", { reduceNoise: v, enabled: true })} />
          {id === "voiceEnhance" && <Slider label={t("Enhance voice")} value={ve.enhanceVoice} min={0} max={100} step={1} onCommit={(v) => call("setVoiceEnhance", { enhanceVoice: v, enabled: true })} />}
        </>
      );
    }
    case "fade":
      if (el.type !== "video" && el.type !== "audio") return null;
      return (
        <>
          <Slider label={t("Fade in")} value={el.fadeInSeconds} min={0} max={Math.min(10, el.duration)} step={0.05} format={(v) => `${v.toFixed(2)}s`} onCommit={(v) => call("setFade", { fadeInSeconds: v })} />
          <Slider label={t("Fade out")} value={el.fadeOutSeconds} min={0} max={Math.min(10, el.duration)} step={0.05} format={(v) => `${v.toFixed(2)}s`} onCommit={(v) => call("setFade", { fadeOutSeconds: v })} />
        </>
      );
    case "ducking":
      if (el.type !== "audio") return null;
      return (
        <>
          <Toggle label={t("Duck under voice")} value={el.ducking.enabled} onChange={(v) => call("setDucking", { enabled: v })} />
          <Slider reset={-12} label={t("Amount")} value={el.ducking.amountDb} min={-40} max={0} step={0.5} format={(v) => `${v.toFixed(1)} dB`} onCommit={(v) => call("setDucking", { amountDb: v, enabled: true })} />
          <Slider reset={0.2} label={t("Attack")} value={el.ducking.attackSeconds} min={0} max={2} step={0.01} format={(v) => `${v.toFixed(2)}s`} onCommit={(v) => call("setDucking", { attackSeconds: v })} />
          <Slider reset={0.4} label={t("Release")} value={el.ducking.releaseSeconds} min={0} max={3} step={0.01} format={(v) => `${v.toFixed(2)}s`} onCommit={(v) => call("setDucking", { releaseSeconds: v })} />
        </>
      );
    case "extractAudio":
      if (el.type !== "video") return null;
      return el.audioDetached ? <div className="muted small">{t("Audio already extracted.")}</div> : <button onClick={() => call("extractAudio")}>{t("Extract audio")}</button>;
    case "beats":
      return (
        <>
          <button className="primary" onClick={() => call("audioOnsets", { addBeatMarkers: true })}>
            {t("Detect beats")}
          </button>
          <Select label={t("Density")} value={project.beatDensity} options={["off", "lowest", "low", "medium", "high", "extreme"]} onChange={(v) => run("setBeatDensity", { density: v })} />
          <button onClick={() => run("addBeatMarker", { time: ui.get().playhead })}>{t("Add marker at playhead")}</button>
          <div className="muted small" style={{ marginTop: 6 }}>
            {project.beatMarkers.length} markers
          </div>
        </>
      );
    case "adjust": {
      if (!("color" in el)) return null;
      const g = el.color.grade;
      return (
        <>
          {COLOR_GRADE_KEYS.map((k) => {
            const prop = `grade.${k}` as const;
            return (
              <Slider
                key={k}
                label={k[0].toUpperCase() + k.slice(1)}
                value={propAt(el, prop, g[k], playhead)}
                min={k === "fade" ? 0 : -100}
                max={100}
                step={1}
                onPreview={(v) => ui.set({ inspectorDraft: { kind: "grade", elementId, key: k, value: v } })}
                onCancel={clearDraft}
                onCommit={(v) => (isKeyframed(prop) ? call("setTransformKeyframe", { property: prop, time: ui.get().playhead, value: v }) : call("setColorGrade", { [k]: v }))}
                keyframed={isKeyframed(prop)}
                onKeyframe={addKf(prop, g[k])}
              />
            );
          })}
          <button onClick={() => call("setColorGrade", { reset: true })}>{t("Reset")}</button>
        </>
      );
    }
    case "adjustPresets":
      return <PreviewTiles kind="adjust" items={ADJUST_PRESETS} onPick={(p) => call("setColorGrade", { presetId: p })} />;
    case "colorWheels": {
      if (!("color" in el)) return null;
      return (
        <div className="color-wheels-grid">
          {WHEELS.map((w) => (
            <ColorWheel
              key={w}
              label={w[0].toUpperCase() + w.slice(1)}
              hue={el.color.wheels[w].hue}
              intensity={el.color.wheels[w].intensity}
              onCommit={(hue, intensity) => call("setColorWheel", { wheel: w, hue, intensity })}
            />
          ))}
        </div>
      );
    }
    case "hsl":
      if (!("color" in el)) return null;
      return <HslPanel hsl={el.color.hsl} call={call} />;
    case "curves":
      if (!("color" in el)) return null;
      return <CurvesPanel points={el.color.curves} onCommit={(channel, points) => call("setCurve", { channel, points })} />;
    case "filters": {
      if (!("color" in el)) return null;
      const f = el.color.filter;
      return (
        <>
          {f && <Slider reset={100} label={t("Intensity")} value={f.intensity} min={0} max={100} step={1} onPreview={(v) => ui.set({ inspectorDraft: { kind: "filter", elementId, intensity: v } })} onCancel={clearDraft} onCommit={(v) => call("applyFilter", { filterId: f.id, intensity: v })} />}
          <PreviewTiles kind="filter" items={FILTERS_CATALOG} active={f?.id ?? "none"} onPick={(p) => call("applyFilter", { filterId: p })} />
        </>
      );
    }
    case "lut": {
      if (!("color" in el)) return null;
      const l = el.color.lut;
      return (
        <>
          {l && <Slider reset={100} label={t("Intensity")} value={l.intensity} min={0} max={100} step={1} onPreview={(v) => ui.set({ inspectorDraft: { kind: "lut", elementId, intensity: v } })} onCancel={clearDraft} onCommit={(v) => call("applyLUT", { lutId: l.id, ...(l.cubePath ? { cubePath: l.cubePath } : {}), intensity: v })} />}
          <PreviewTiles
            kind="lut"
            items={[{ id: "none", name: "None" }, ...LUTS_CATALOG]}
            active={l?.id ?? "none"}
            onPick={(p) =>
              p === "custom"
                ? void ipcRenderer.invoke("pick-files", { extensions: ["cube"], multi: false }).then((f: string[]) => f[0] && call("applyLUT", { lutId: "custom", cubePath: f[0] }))
                : call("applyLUT", { lutId: p })
            }
          />
        </>
      );
    }
    case "effects":
      if (!("effects" in el)) return null;
      return <EffectsPanel el={el} call={call} playhead={playhead} />;
    case "transitions": {
      const next = project.transitions.find((t) => t.fromElementId === elementId);
      if (!onMain) return <div className="muted small">{t("Transitions go between main-track clips.")}</div>;
      return (
        <>
          {next && (
            <>
              <Slider reset={0.5} label={t("Duration")} value={next.durationSeconds} min={0.1} max={2} step={0.05} format={(v) => `${v.toFixed(2)}s`} onCommit={(v) => call("addTransition", { fromElementId: elementId, type: next.type, durationSeconds: v })} />
              <button onClick={() => run("addTransition", { fromElementId: elementId, type: "none" })}>{t("Remove")}</button>
            </>
          )}
          <PreviewTiles kind="transition" items={TRANSITIONS_CATALOG} active={next?.type ?? "none"} onPick={(t) => run("addTransition", { fromElementId: elementId, type: t })} />
        </>
      );
    }
    case "cutout":
      return (
        <>
          <Unavailable features={features} need="vision" />
          <div className="muted small">{t("Lift the person or subject at the playhead into a sticker, or track it for the rest of the clip.")}</div>
          <div className="row" style={{ marginTop: 8, flexWrap: "wrap" }}>
            <button className="primary" disabled={noVision} onClick={() => call("addStickerFromCutout", { time: ui.get().playhead, kind: "person" })}>
              {t("Cut out person")}
            </button>
            <button disabled={noVision} onClick={() => call("addStickerFromCutout", { time: ui.get().playhead, kind: "subject" })}>{t("Cut out subject")}</button>
            <button disabled={noVision} onClick={() => call("trackObject", { target: "person" })}>{t("Track person")}</button>
          </div>
        </>
      );
    case "subjectEffect":
      return (
        <>
          <Unavailable features={features} need="vision" />
          <PreviewTiles
            kind="subject"
            items={EFFECTS_CATALOG.filter((e) => e.data.requiresSubjectMask)}
            onPick={(fx) =>
              noVision
                ? live.toast("info", "Subject detection is not available on this computer.")
                : void live.run("applySubjectEffect", { elementId, effectId: fx, waitSeconds: 0 }).then((r) => r && live.toast("info", "Tracking the subject… the effect appears when it finishes"))
            }
          />
        </>
      );
    case "textEdit":
      if (el.type !== "text") return null;
      return <TextEdit key={el.id} text={el.text} onCommit={(text) => call("editText", { text })} />;
    case "textStyle":
      if (el.type !== "text" && el.type !== "caption") return null;
      return <TextStylePanel element={el} captionIds={el.type === "caption" ? Object.values(project.elements).filter((item) => item.type === "caption").map((item) => item.id) : []} />;
    case "textAnimation": {
      if (el.type !== "text") return null;
      return (
        <>
          {(["in", "out", "loop"] as const).map((slot) => (
            <Select
              key={slot}
              label={slot === "in" ? "In" : slot === "out" ? "Out" : "Loop"}
              value={el.animation[slot]?.id ?? "none"}
              options={[["none", "None"], ...TEXT_ANIMATIONS.filter((a) => a.data.slot === slot).map((a) => [a.id, a.name] as [string, string])]}
              onChange={(v) => call("setTextAnimation", { [slot]: { id: v } })}
            />
          ))}
        </>
      );
    }
    case "textToSpeech":
      if (el.type !== "text") return null;
      return (
        <>
          <Unavailable features={features} need="speech" />
          {(!features || features.speech) && <TtsPanel onSpeak={(voice, rate) => call("applyTextToSpeech", { ...(voice ? { voice } : {}), rate })} />}
        </>
      );
    case "captionsTranscript":
      if (el.type !== "caption") return null;
      return <CaptionWords el={el} />;
    default:
      return <div className="muted small">{t("No controls for this panel.")}</div>;
  }
}

function VolumePanel({ el, call }: { el: Extract<Element, { type: "video" | "audio" }>; call: (tool: string, args?: Args) => void }) {
  const [lufs, setLufs] = useState<{ integratedLufs?: number; truePeakDbfs?: number; rangeLu?: number } | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const measure = async () => {
    setMeasuring(true);
    try {
      const r = await live.call<{ integratedLufs?: number; truePeakDbfs?: number; rangeLu?: number }>("loudness", { elementId: el.id });
      setLufs(r);
    } catch (e) {
      live.toast("error", (e as Error).message);
    } finally {
      setMeasuring(false);
    }
  };
  return (
    <>
      <Slider label={t("Volume")} value={db(el.volume)} min={-60} max={20} step={0.5} format={(v) => `${v.toFixed(1)} dB`} onCommit={(v) => call("setSound", { volumeDb: v })} />
      <Slider reset={0} label={t("Pitch")} value={el.pitchSemitones ?? 0} min={-12} max={12} step={0.5} format={(v) => `${v > 0 ? "+" : ""}${v.toFixed(1)} st`} onCommit={(v) => call("setPitch", { semitones: v })} />
      <Toggle label={t("Mute")} value={el.muted} onChange={(v) => call("setSound", { muted: v })} />
      <div className="section-title" style={{ marginTop: 10 }}>{t("Voice changers & FX")}</div>
      {(el.audioEffects ?? []).map((fx) => {
        const def = AUDIO_EFFECTS_CATALOG.find((c) => c.id === fx.effectId);
        return (
          <div key={fx.instanceId} style={{ borderBottom: "1px solid var(--line)", paddingBottom: 6, marginBottom: 6 }}>
            <div className="row">
              <b className="grow" style={{ flex: 1 }}>{def?.name ?? fx.effectId}</b>
              <button className="icon ghost" title={t("Remove")} aria-label={t("Remove")} onClick={() => call("applyAudioEffect", { effectId: fx.effectId, instanceId: fx.instanceId, remove: true })}>
                <EditorIcon name="close" size={14} />
              </button>
            </div>
            <Slider reset={100} label={t("Intensity")} min={0} max={100} step={1} value={fx.intensity} onCommit={(v) => call("applyAudioEffect", { effectId: fx.effectId, instanceId: fx.instanceId, intensity: v })} />
          </div>
        );
      })}
      <select
        aria-label={t("Add audio effect")}
        value=""
        onChange={(e) => { if (e.target.value) call("applyAudioEffect", { effectId: e.target.value }); }}
        style={{ width: "100%", marginBottom: 6 }}
      >
        <option value="">{t("Add audio effect")}…</option>
        {AUDIO_EFFECTS_CATALOG.map((fx) => (
          <option key={fx.id} value={fx.id}>{fx.name}</option>
        ))}
      </select>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="ghost icon-btn" disabled={measuring} onClick={() => void measure()}>
          <EditorIcon name="gauge" size={14} /><span>{measuring ? t("Measuring…") : t("Measure loudness")}</span>
        </button>
        <button
          className="ghost icon-btn"
          disabled={measuring}
          title={t("Normalize audio loudness to -14 LUFS (YouTube/TikTok standard)")}
          onClick={async () => {
            setMeasuring(true);
            live.toast("info", "Normalizing audio to -14 LUFS…");
            try {
              const r = await live.run("processAudio", { elementId: el.id, normalizeLufs: -14 });
              if (r) live.toast("info", "Normalized to -14 LUFS");
            } finally {
              setMeasuring(false);
            }
          }}
        >
          <EditorIcon name="waveform" size={14} /><span>{t("Normalize -14 LUFS")}</span>
        </button>
      </div>
      {lufs && lufs.integratedLufs !== undefined && (
        <div className="muted small" style={{ marginTop: 6 }}>
          {lufs.integratedLufs.toFixed(1)} LUFS{lufs.truePeakDbfs !== undefined ? ` · Peak ${lufs.truePeakDbfs.toFixed(1)} dBTP` : ""}{lufs.rangeLu !== undefined ? ` · LRA ${lufs.rangeLu.toFixed(1)}` : ""}
        </div>
      )}
    </>
  );
}
