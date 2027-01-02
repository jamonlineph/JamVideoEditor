import type { AlignEdge } from "@jamcut/core";
import { EditorIcon, type EditorIconName } from "../EditorIcon.js";
import { t } from "../i18n.js";
import { ui } from "../uiStore.js";
import { run } from "./controls.js";

const edges = (): [AlignEdge, EditorIconName, string][] => [
  ["left", "alignLeft", t("Align left")],
  ["center", "alignCenter", t("Align centre")],
  ["right", "alignRight", t("Align right")],
  ["top", "alignTop", t("Align top")],
  ["middle", "alignMiddle", t("Align middle")],
  ["bottom", "alignBottom", t("Align bottom")],
];

/** Put clips against an edge of the picture, or in its middle. */
export function AlignButtons({ ids }: { ids: string[] }) {
  return (
    <div className="align-buttons" role="group" aria-label={t("Align")}>
      {edges().map(([edge, icon, label]) => (
        <button key={edge} className="icon" aria-label={label} title={label} onClick={() => run("alignElements", { elementIds: ids, edge, time: ui.get().playhead })}><EditorIcon name={icon} /></button>
      ))}
    </div>
  );
}
