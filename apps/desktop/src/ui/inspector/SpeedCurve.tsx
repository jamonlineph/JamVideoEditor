import { normalizeSpeedPoints, rateAt, sourcePositionAtTime, timelineDurationFor, type Element, type SpeedPoint } from "@jamcut/core";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n.js";
import { live } from "../live.js";
import { capturePointer, useUi } from "../uiStore.js";

// The speed of a clip along its length: drag the points, tap the line to add one.

/** The speeds are written to the right of the lines. */
const [W, H, PAD, LABELS] = [300, 190, 12, 30];
const [MIN, MAX] = [0.1, 10];
const GRID = [0.1, 0.5, 1, 2, 5, 10];
/** How near a finger or pointer takes a point, and how close two points may be. */
const GRAB_PX = 22;
const GAP = 0.01;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Speeds are evenly spaced by how many times faster they are, so 0.5x and 2x lie equally far from 1x. */
const yOf = (rate: number) => PAD + (1 - Math.log(clamp(rate, MIN, MAX) / MIN) / Math.log(MAX / MIN)) * (H - 2 * PAD);
const rateOf = (y: number) => clamp(MIN * (MAX / MIN) ** (1 - (y - PAD) / (H - 2 * PAD)), MIN, MAX);
const xOf = (position: number) => PAD + position * (W - PAD - LABELS);
const label = (rate: number) => `${rate < 1 ? rate.toFixed(2) : rate.toFixed(1)}×`;

export function SpeedCurve({ el }: { el: Extract<Element, { type: "video" | "audio" }> }) {
  const saved: SpeedPoint[] = el.speed.mode === "curve" ? el.speed.points : [{ position: 0, rate: el.speed.rate }, { position: 1, rate: el.speed.rate }];
  const [draft, setDraft] = useState<SpeedPoint[] | null>(null);
  const [active, setActive] = useState(-1);
  const drag = useRef<{ index: number; moved: boolean; points: SpeedPoint[] } | null>(null);
  const playhead = useUi("playhead");
  useEffect(() => {
    setDraft(null);
    setActive(-1);
    drag.current = null;
  }, [el.id]);
  const points = draft ?? saved;
  const chosen = points[active];
  const inner = active > 0 && active < points.length - 1;

  const at = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * H;
    return { position: clamp((x - PAD) / (W - PAD - LABELS), 0, 1), rate: rateOf(y), near: (p: SpeedPoint) => Math.hypot(((xOf(p.position) - x) * r.width) / W, ((yOf(p.rate) - y) * r.height) / H) };
  };
  const commit = (next: SpeedPoint[]) => {
    setDraft(next);
    void live.run("setSpeedCurve", { elementId: el.id, points: normalizeSpeedPoints(next) }).finally(() => setDraft((d) => (d === next ? null : d)));
  };
  const round = (rate: number) => Math.round(rate * 100) / 100;
  const add = (position: number, rate: number) => {
    const point = { position, rate: round(rate) };
    const next = [...points, point].sort((a, b) => a.position - b.position);
    return { next, index: next.indexOf(point) };
  };
  const inside = playhead >= el.start && playhead <= el.start + el.duration;
  const along = inside ? sourcePositionAtTime(playhead - el.start, el.duration, el.speed) : null;
  const canAdd = along !== null && points.every((p) => Math.abs(p.position - along) > GAP);
  const length = timelineDurationFor(el.sourceDurationSourceSeconds, { mode: "curve", points });
  // Between two points the speed changes evenly, which bends on this scale.
  const line = Array.from({ length: 121 }, (_, i) => `${xOf(i / 120)},${yOf(rateAt(points, i / 120))}`).join(" ");

  return (
    <div className="speed-curve">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="group"
        aria-label={t("Speed curve")}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          const p = at(e);
          const distances = points.map(p.near);
          let index = distances.indexOf(Math.min(...distances));
          let next = points;
          let added = false;
          if (distances[index] > GRAB_PX) {
            if (points.some((q) => Math.abs(q.position - p.position) <= GAP)) return;
            ({ next, index } = add(p.position, p.rate));
            added = true;
          }
          capturePointer(e.currentTarget, e.pointerId);
          drag.current = { index, moved: added, points: next };
          setActive(index);
          setDraft(next);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const p = at(e);
          if (!d.moved && p.near(d.points[d.index]) < 4) return;
          const next = [...d.points];
          const edge = d.index === 0 || d.index === next.length - 1;
          next[d.index] = { position: edge ? next[d.index].position : clamp(p.position, next[d.index - 1].position + GAP, next[d.index + 1].position - GAP), rate: round(p.rate) };
          drag.current = { ...d, moved: true, points: next };
          setDraft(next);
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          if (d?.moved) commit(d.points);
          else setDraft(null);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDraft(null);
        }}
      >
        {GRID.map((rate) => (
          <g key={rate} className={rate === 1 ? "normal" : ""}>
            <line x1={PAD} x2={W - LABELS} y1={yOf(rate)} y2={yOf(rate)} />
            <text x={W - 4} y={yOf(rate) + 3} textAnchor="end">{rate}×</text>
          </g>
        ))}
        {along !== null && <line className="now" x1={xOf(along)} x2={xOf(along)} y1={PAD} y2={H - PAD} />}
        <polyline points={line} />
        {points.map((p, i) => <circle key={i} className={i === active ? "on" : ""} cx={xOf(p.position)} cy={yOf(p.rate)} r={i === active ? 7 : 5.5} />)}
      </svg>
      <div className="row speed-curve-info">
        <span className="grow">{t("Length")}: <strong>{length.toFixed(2)}s</strong></span>
        {chosen && <span>{t("Point")}: <strong>{label(chosen.rate)}</strong></span>}
      </div>
      <div className="row">
        <button disabled={!canAdd} title={t("Add a point at the playhead")} onClick={() => {
          const { next, index } = add(along!, rateAt(points, along!));
          setActive(index);
          commit(next);
        }}>{t("Add point")}</button>
        <button disabled={!inner} onClick={() => {
          commit(points.filter((_, i) => i !== active));
          setActive(-1);
        }}>{t("Remove point")}</button>
        <button onClick={() => {
          setActive(-1);
          void live.run("setSpeed", { elementId: el.id, rate: 1 });
        }}>{t("Reset")}</button>
      </div>
    </div>
  );
}
