import { useRef, type ReactNode } from "react";
import { DOCK_LABEL, DOCK_RAIL } from "./Dock.js";
import { EditorIcon, type EditorIconName } from "./EditorIcon.js";
import { clipSections } from "./Inspector.js";
import { t } from "./i18n.js";
import { openPanel, run } from "./inspector/controls.js";
import { live, selectedElements, useLive } from "./live.js";
import { ui, useUi, type UiState } from "./uiStore.js";

// The phone layout's two parts: the toolbar under the timeline, and the header of the panels that rise from it.

type Panel = "library" | "inspector";

function Tool({ icon, label, on, disabled, onClick }: { icon: EditorIconName; label: string; on?: boolean; disabled?: boolean; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button className={on ? "selected-tool" : "ghost"} aria-label={label} aria-pressed={on} disabled={disabled} onClick={onClick}>
      <EditorIcon name={icon} size={20} /><span>{label}</span>
    </button>
  );
}

/** What you can add when nothing is selected, and what you can do to the clip when something is. */
export function PhoneToolbar({ panel, onPanel, onTool, onImport }: {
  panel: Panel | null;
  onPanel: (panel: Panel, open: boolean) => void;
  onTool: (tab: UiState["dockTab"]) => void;
  onImport: () => void;
}) {
  const s = useLive();
  const dockTab = useUi("dockTab");
  const activePanel = useUi("panel");
  useUi("panelPicks");
  const recording = useUi("recorder");
  const selectMore = useUi("selectMore");
  const selected = selectedElements(s);
  let tools: ReactNode;
  if (selected.length) {
    const el = selected[0];
    const sections = selected.length === 1 ? clipSections(el, activePanel, s.appState?.activeTool) : null;
    const settingsOpen = panel === "inspector";
    tools = (
      <>
        <Tool icon="back" label={t("Done")} onClick={() => {
          if (panel) onPanel(panel, false);
          ui.set({ selectMore: false });
          void live.call("setSelection", { elementIds: [] }).catch(() => {});
        }} />
        {sections
          ? sections.tabs.map((section) => {
              const on = settingsOpen && section.id === sections.tab.id;
              return <Tool key={section.id} icon={section.icon} label={t(section.label)} on={on} onClick={() => {
                sections.openTab(section);
                onPanel("inspector", !on);
              }} />;
            })
          : <Tool icon="sliders" label={t("Edit")} on={settingsOpen} onClick={() => onPanel("inspector", !settingsOpen)} />}
        <Tool icon="check" label={t("Select more")} on={selectMore} onClick={() => ui.set({ selectMore: !selectMore })} />
        {selected.length > 1 && !(el.groupId && selected.every((x) => x.groupId === el.groupId)) && <Tool icon="group" label={t("Group")} onClick={() => {
          ui.set({ selectMore: false });
          run("groupClips", { elementIds: selected.map((x) => x.id) });
        }} />}
        {!el.locked && <Tool icon="copy" label={t("Duplicate")} onClick={() => run("duplicate", { elementIds: selected.map((x) => x.id) })} />}
        {sections && !el.locked && (el.type === "video" || el.type === "image" || el.type === "audio") && <Tool icon="replace" label={t("Replace")} onClick={() => {
          openPanel(el.type, "replace");
          onPanel("inspector", true);
        }} />}
        <Tool icon="more" label={t("More")} onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          window.dispatchEvent(new CustomEvent("jamcut-clip-menu", { detail: { x: r.left, y: r.top, elementId: el.id } }));
        }} />
      </>
    );
  } else {
    tools = (
      <>
        <Tool icon="import" label={t("Import")} disabled={!s.connected} onClick={onImport} />
        {DOCK_RAIL.map((tool) => (
          <Tool key={tool} icon={tool} label={t(DOCK_LABEL[tool])} on={panel === "library" && (dockTab === tool || (tool === "filters" && dockTab === "luts"))} onClick={() => onTool(tool)} />
        ))}
        <Tool icon="voice" label={t("Voiceover")} on={recording} onClick={() => {
          if (panel) onPanel(panel, false);
          ui.set({ recorder: !recording });
        }} />
        <Tool icon="sliders" label={t("Project")} on={panel === "inspector"} onClick={() => onPanel("inspector", panel !== "inspector")} />
      </>
    );
  }
  // A new key starts the row from its beginning again when the tools change.
  return <nav key={selected.length ? "clip" : "add"} className="phone-toolbar" aria-label={selected.length ? t("Clip tools") : t("Media and effects")}>{tools}</nav>;
}

const SHEET_SHARE = { min: 0.34, normal: 0.52, max: 0.82 };

/** Top of a phone panel. Drag it up for more room, or down past its smallest size to close. */
export function SheetHeader({ title, icon, share, onShare, onClose }: { title: string; icon: EditorIconName; share: number; onShare: (share: number) => void; onClose: () => void }) {
  const drag = useRef<{ y: number; share: number; height: number; moved: boolean } | null>(null);
  const wanted = useRef(share);
  const tall = share > (SHEET_SHARE.normal + SHEET_SHARE.max) / 2;
  const follow = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || (!d.moved && Math.abs(e.clientY - d.y) < 5)) return;
    if (!d.moved) e.currentTarget.setPointerCapture(e.pointerId);
    d.moved = true;
    wanted.current = d.share + (d.y - e.clientY) / d.height;
    onShare(Math.max(SHEET_SHARE.min, Math.min(SHEET_SHARE.max, wanted.current)));
  };
  const end = () => {
    const moved = drag.current?.moved;
    drag.current = null;
    if (moved && wanted.current < SHEET_SHARE.min - 0.08) {
      onShare(SHEET_SHARE.normal);
      onClose();
    }
  };
  return (
    <div
      className="sheet-header"
      onPointerDown={(e) => {
        if (e.button !== 0 || (e.target as Element).closest(".sheet-close")) return;
        drag.current = { y: e.clientY, share, height: e.currentTarget.closest(".editor")!.clientHeight, moved: false };
        wanted.current = share;
      }}
      onPointerMove={follow}
      onPointerUp={(e) => {
        // On a busy phone the finger can lift before its last moves were handled.
        follow(e);
        end();
      }}
      onPointerCancel={end}
    >
      <h2><EditorIcon name={icon} size={16} />{title}</h2>
      <button className="sheet-grip" aria-label={tall ? t("Make the panel smaller") : t("Make the panel taller")} onClick={() => onShare(tall ? SHEET_SHARE.normal : SHEET_SHARE.max)} />
      <button className="ghost icon sheet-close" aria-label={t("Close panel")} onClick={onClose}><EditorIcon name="close" /></button>
    </div>
  );
}
