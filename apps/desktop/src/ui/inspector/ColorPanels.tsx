import { HSL_BANDS } from "@jamcut/core";
import { useState } from "react";
import { t } from "../i18n.js";
import { capturePointer } from "../uiStore.js";
import { type Args, Slider } from "./controls.js";

// HSL bands and RGB/luma curves.

export function HslPanel({ hsl, call }: { hsl: Record<(typeof HSL_BANDS)[number], { hue: number; saturation: number; luminance: number }>; call: (tool: string, args: Args) => void }) {
  const [band, setBand] = useState<(typeof HSL_BANDS)[number]>("red");
  const b = hsl[band];
  return (
    <>
      <div className="chips">
        {HSL_BANDS.map((h) => (
          <button key={h} className={band === h ? "on" : ""} onClick={() => setBand(h)}>
            {h}
          </button>
        ))}
      </div>
      <Slider label={t("Hue")} value={b.hue} min={-100} max={100} step={1} onCommit={(v) => call("setHSL", { band, hue: v })} />
      <Slider label={t("Saturation")} value={b.saturation} min={-100} max={100} step={1} onCommit={(v) => call("setHSL", { band, saturation: v })} />
      <Slider label={t("Luminance")} value={b.luminance} min={-100} max={100} step={1} onCommit={(v) => call("setHSL", { band, luminance: v })} />
    </>
  );
}

/** Drag the points of a tone curve; click empty space to add, double-click a point to remove. */
export function CurvesPanel({ points, onCommit }: { points: Record<"luma" | "red" | "green" | "blue", { x: number; y: number }[]>; onCommit: (channel: string, pts: { x: number; y: number }[]) => void }) {
  const [channel, setChannel] = useState<"luma" | "red" | "green" | "blue">("luma");
  const [drag, setDrag] = useState<{ x: number; y: number }[] | null>(null);
  const [idx, setIdx] = useState(-1);
  const pts = drag ?? points[channel];
  const S = 240;
  const color = { luma: "#ffffff", red: "#ff5a5a", green: "#5aff7a", blue: "#5a9bff" }[channel];
  const pos = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)) };
  };
  return (
    <>
      <div className="chips">
        {(["luma", "red", "green", "blue"] as const).map((c) => (
          <button key={c} className={channel === c ? "on" : ""} onClick={() => setChannel(c)}>
            {c}
          </button>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${S} ${S}`}
        style={{ width: "100%", aspectRatio: "1", background: "#19161a", borderRadius: 8, touchAction: "none" }}
        onPointerDown={(e) => {
          const p = pos(e);
          let i = pts.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.05);
          let next = [...pts];
          if (i < 0) {
            next = [...pts, p].sort((a, b) => a.x - b.x);
            i = next.indexOf(p);
          }
          capturePointer(e.currentTarget, e.pointerId);
          setDrag(next);
          setIdx(i);
        }}
        onPointerMove={(e) => {
          if (!drag || idx < 0) return;
          const p = pos(e);
          const next = [...drag];
          const lo = idx > 0 ? next[idx - 1].x + 0.01 : 0;
          const hi = idx < next.length - 1 ? next[idx + 1].x - 0.01 : 1;
          next[idx] = { x: Math.min(hi, Math.max(lo, p.x)), y: p.y };
          setDrag(next);
        }}
        onPointerUp={() => {
          if (drag) onCommit(channel, drag);
          setDrag(null);
          setIdx(-1);
        }}
        onDoubleClick={(e) => {
          const p = pos(e as unknown as React.PointerEvent<SVGSVGElement>);
          const i = points[channel].findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.05);
          if (i > 0 && i < points[channel].length - 1) onCommit(channel, points[channel].filter((_, j) => j !== i));
        }}
      >
        {[0.25, 0.5, 0.75].map((g) => (
          <g key={g} stroke="#2f292d">
            <line x1={g * S} y1={0} x2={g * S} y2={S} />
            <line x1={0} y1={g * S} x2={S} y2={g * S} />
          </g>
        ))}
        <line x1={0} y1={S} x2={S} y2={0} stroke="#3a3237" strokeDasharray="4 4" />
        <polyline fill="none" stroke={color} strokeWidth={2} points={pts.map((p) => `${p.x * S},${(1 - p.y) * S}`).join(" ")} />
        {pts.map((p, i) => (
          <circle key={i} cx={p.x * S} cy={(1 - p.y) * S} r={5} fill={i === idx ? color : "#0f0c0e"} stroke={color} strokeWidth={2} />
        ))}
      </svg>
      <button style={{ marginTop: 8 }} onClick={() => onCommit(channel, [{ x: 0, y: 0 }, { x: 1, y: 1 }])}>
        Reset {channel}
      </button>
    </>
  );
}

/** Interactive circular color wheel for shadows / midtones / highlights (Lift / Gamma / Gain). */
export function ColorWheel({ label, hue, intensity, onCommit }: { label: string; hue: number; intensity: number; onCommit: (hue: number, intensity: number) => void }) {
  const [drag, setDrag] = useState<{ hue: number; intensity: number } | null>(null);
  const current = drag ?? { hue, intensity };
  const rad = (current.hue * Math.PI) / 180;
  const r = (Math.min(100, Math.max(0, current.intensity)) / 100) * 44;
  const px = 50 + Math.cos(rad) * r;
  const py = 50 + Math.sin(rad) * r;
  const read = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const dy = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    const dist = Math.min(1, Math.hypot(dx, dy));
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    return { hue: Math.round(deg), intensity: Math.round(dist * 100) };
  };
  return (
    <div className="color-wheel-card">
      <div className="color-wheel-head">
        <strong>{label}</strong>
        <button type="button" className="ghost small" onClick={() => onCommit(0, 0)}>{t("Reset")}</button>
      </div>
      <div className="color-wheel-wrap">
        <svg
          className="color-wheel-svg"
          viewBox="0 0 100 100"
          role="slider"
          aria-label={label}
          aria-valuetext={`${current.hue}°, ${current.intensity}%`}
          onPointerDown={(e) => {
            capturePointer(e.currentTarget, e.pointerId);
            setDrag(read(e));
          }}
          onPointerMove={(e) => {
            if (!drag) return;
            setDrag(read(e));
          }}
          onPointerUp={(e) => {
            if (!drag) return;
            const final = read(e);
            setDrag(null);
            onCommit(final.hue, final.intensity);
          }}
          onPointerCancel={() => setDrag(null)}
          onDoubleClick={() => onCommit(0, 0)}
        >
          <foreignObject x="4" y="4" width="92" height="92">
            <div className="color-wheel-disc" />
          </foreignObject>
          <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
          <line x1="50" y1="6" x2="50" y2="94" stroke="rgba(255,255,255,0.16)" strokeWidth="0.8" />
          <line x1="6" y1="50" x2="94" y2="50" stroke="rgba(255,255,255,0.16)" strokeWidth="0.8" />
          <circle cx={px} cy={py} r="5.5" fill="rgba(255,255,255,0.9)" stroke="#141215" strokeWidth="2" />
        </svg>
        <div className="muted small color-wheel-readout">{current.hue}° · {current.intensity}%</div>
      </div>
    </div>
  );
}
