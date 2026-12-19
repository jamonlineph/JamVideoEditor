import { useRef, useState } from "react";
import { EFFECTS_CATALOG, parseEffectProperty, type Element, type KeyframeProperty } from "@jamcut/core";
import { EditorIcon } from "../EditorIcon.js";
import { t } from "../i18n.js";
import { seek } from "../uiStore.js";
import { run, Title } from "./controls.js";

// The keyframes on a clip, with jump-to, easing presets, and an interactive cubic-bezier graph editor.

const BEZIER_PRESETS: [string, [number, number, number, number]][] = [
  ["Linear", [0, 0, 1, 1]],
  ["Ease In", [0.42, 0, 1, 1]],
  ["Ease Out", [0, 0, 0.58, 1]],
  ["Ease InOut", [0.42, 0, 0.58, 1]],
  ["Snappy", [0.16, 1, 0.3, 1]],
  ["Overshoot", [0.34, 1.56, 0.64, 1]],
];

function keyframeLabel(el: Element, prop: KeyframeProperty): string {
  if (prop.startsWith("grade.")) return `${prop[6].toUpperCase()}${prop.slice(7)} · Adjust`;
  const effect = parseEffectProperty(prop);
  if (effect) {
    const fx = "effects" in el ? el.effects.find((e) => e.instanceId === effect.instanceId) : undefined;
    const name = EFFECTS_CATALOG.find((e) => e.id === fx?.effectId)?.name ?? fx?.effectId ?? "Effect";
    return `${name} · ${effect.param === "intensity" ? "Intensity" : effect.param}`;
  }
  return prop;
}

/** Interactive SVG cubic-bezier curve editor with draggable control handles. */
function BezierGraphEditor({
  value,
  onCommit,
}: {
  value: [number, number, number, number];
  onCommit: (bezier: [number, number, number, number]) => void;
}) {
  const [pts, setPts] = useState<[number, number, number, number]>(value);
  const dragging = useRef<0 | 1 | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const size = 148;
  const pad = 22;
  const span = size - pad * 2;
  const toX = (x: number) => pad + x * span;
  const toY = (y: number) => size - pad - y * span;

  const updateFromPointer = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || dragging.current === null) return;
    const x = Math.max(0, Math.min(1, (clientX - rect.left - pad) / span));
    const y = Math.max(-0.5, Math.min(1.5, (size - pad - (clientY - rect.top)) / span));
    const next: [number, number, number, number] = [...pts] as [number, number, number, number];
    if (dragging.current === 0) {
      next[0] = Number(x.toFixed(2));
      next[1] = Number(y.toFixed(2));
    } else {
      next[2] = Number(x.toFixed(2));
      next[3] = Number(y.toFixed(2));
    }
    setPts(next);
  };

  const [x1, y1, x2, y2] = pts;
  const path = `M ${toX(0)} ${toY(0)} C ${toX(x1)} ${toY(y1)}, ${toX(x2)} ${toY(y2)}, ${toX(1)} ${toY(1)}`;
  return (
    <div style={{ padding: "8px 0", borderBottom: "1px solid var(--line)", marginBottom: 8 }}>
      <div className="row" style={{ gap: 10, alignItems: "center" }}>
        <svg
          ref={svgRef}
          width={size}
          height={size}
          style={{ background: "var(--surface-2, #151519)", borderRadius: 8, touchAction: "none", flexShrink: 0, border: "1px solid var(--line)" }}
          onPointerMove={(e) => {
            if (dragging.current !== null) updateFromPointer(e.clientX, e.clientY);
          }}
          onPointerUp={() => {
            if (dragging.current !== null) {
              dragging.current = null;
              onCommit(pts);
            }
          }}
        >
          <rect x={pad} y={pad} width={span} height={span} fill="none" stroke="rgba(255,255,255,0.1)" />
          <line x1={toX(0)} y1={toY(0)} x2={toX(1)} y2={toY(1)} stroke="rgba(255,255,255,0.18)" strokeDasharray="3 3" />
          <line x1={toX(0)} y1={toY(0)} x2={toX(x1)} y2={toY(y1)} stroke="var(--accent, #ff3b5c)" strokeOpacity="0.6" />
          <line x1={toX(1)} y1={toY(1)} x2={toX(x2)} y2={toY(y2)} stroke="#6aa8ff" strokeOpacity="0.6" />
          <path d={path} fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx={toX(x1)} cy={toY(y1)} r="7" fill="var(--accent, #ff3b5c)" style={{ cursor: "grab" }} onPointerDown={(e) => { dragging.current = 0; (e.target as Element).setPointerCapture?.(e.pointerId); }} />
          <circle cx={toX(x2)} cy={toY(y2)} r="7" fill="#6aa8ff" style={{ cursor: "grab" }} onPointerDown={(e) => { dragging.current = 1; (e.target as Element).setPointerCapture?.(e.pointerId); }} />
        </svg>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
          {BEZIER_PRESETS.map(([name, b]) => (
            <button key={name} type="button" className="ghost small" style={{ textAlign: "left", padding: "3px 6px" }} onClick={() => { setPts(b); onCommit(b); }}>
              {name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function KeyframesPanel({ el, playhead }: { el: Element; playhead: number }) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const props = Object.entries(el.keyframes ?? {}).filter(([, k]) => k && k.length) as [
    KeyframeProperty,
    { offsetSeconds: number; value: number; easing?: { type: string; bezier?: [number, number, number, number] } }[],
  ][];
  if (!props.length) return <div className="muted small">No keyframes yet. Use the ◆ next to a slider (Transform, Opacity, Adjust, Effects) to add one at the playhead.</div>;
  return (
    <>
      {props.map(([prop, kfs]) => (
        <div key={prop}>
          <Title>{keyframeLabel(el, prop)}</Title>
          {kfs.map((k) => {
            const keyId = `${prop}:${k.offsetSeconds}`;
            const active = editingKey === keyId;
            return (
              <div key={k.offsetSeconds}>
                <div className="list-row">
                  <button className="icon ghost" title={t("Go to keyframe")} aria-label={t("Go to keyframe")} onClick={() => seek(el.start + k.offsetSeconds)}>
                    <EditorIcon name="keyframe" filled size={13} />
                  </button>
                  <span className="grow small">
                    {(el.start + k.offsetSeconds).toFixed(2)}s = {k.value.toFixed(3)}
                  </span>
                  <button className={`icon ghost${active ? " on" : ""}`} title={t("Curve editor")} aria-label={t("Curve editor")} onClick={() => setEditingKey(active ? null : keyId)}>
                    <EditorIcon name="curve" size={13} />
                  </button>
                  <select
                    value={k.easing?.type ?? "linear"}
                    onChange={(e) => {
                      const type = e.target.value;
                      run("setKeyframeEasing", {
                        elementId: el.id,
                        property: prop,
                        offsetSeconds: k.offsetSeconds,
                        easing: type === "cubicBezier" ? { type, bezier: k.easing?.bezier ?? [0.42, 0, 0.58, 1] } : { type },
                      });
                    }}
                  >
                    {["linear", "easeIn", "easeOut", "easeInOut", "cubicBezier", "hold"].map((opt) => (
                      <option key={opt}>{opt}</option>
                    ))}
                  </select>
                  <button className="icon ghost" title={t("Remove")} aria-label={t("Remove")} onClick={() => run("removeTransformKeyframe", { elementId: el.id, property: prop, offsetSeconds: k.offsetSeconds })}>
                    <EditorIcon name="close" size={14} />
                  </button>
                </div>
                {active && (
                  <BezierGraphEditor
                    value={k.easing?.bezier ?? [0.42, 0, 0.58, 1]}
                    onCommit={(bezier) => run("setKeyframeEasing", { elementId: el.id, property: prop, offsetSeconds: k.offsetSeconds, easing: { type: "cubicBezier", bezier } })}
                  />
                )}
              </div>
            );
          })}
        </div>
      ))}
      <div className="muted small" style={{ marginTop: 8 }}>
        Playhead at {(playhead - el.start).toFixed(2)}s into the clip.
      </div>
    </>
  );
}
