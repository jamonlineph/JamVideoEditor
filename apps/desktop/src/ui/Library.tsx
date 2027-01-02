import { useMemo, useState, type ReactNode } from "react";
import { matchesSearch } from "@jamcut/core";
import type { LibraryKind } from "@jamcut/engine";
import { live, useLive } from "./live.js";
import { EditorIcon } from "./EditorIcon.js";
import { t } from "./i18n.js";

/** What the library needs to know of a look or sound: catalog items as they are, or a file. */
export interface LibraryItem {
  id: string;
  name: string;
  category: string;
  group?: string;
  aliases?: string[];
  tags?: string[];
  description?: string;
}

/** Group names come from the catalog ids; the ones not listed here are shown as written there. */
const GROUP_NAMES: Record<string, () => string> = {
  blur: () => t("Blur"), light: () => t("Light"), color: () => t("Color"), info: () => t("Info"), music: () => t("Music"), sfx: () => t("Sound effects"),
  basic: () => t("Basic"), cinematic: () => t("Cinematic"), mono: () => t("Black and white"), detail: () => t("Detail"), retro: () => t("Retro"), subject: () => t("Subject"),
  texture: () => t("Texture"), glitch: () => t("Glitch"), stylize: () => t("Stylized"), distort: () => t("Distortion"), motion: () => t("Motion"), key: () => t("Green screen"),
  Natural: () => t("Natural"), Warm: () => t("Warm"), Cool: () => t("Cool"), Film: () => t("Film"), Vivid: () => t("Vivid"), "Black & White": () => t("Black and white"), "City looks": () => t("City looks"),
  slide: () => t("Slide"), zoom: () => t("Zoom"), wipe: () => t("Wipe"), custom: () => t("Custom"),
  arrows: () => t("Arrows"), shapes: () => t("Shapes"), marks: () => t("Marks"), callouts: () => t("Callouts"), doodles: () => t("Doodles"), ui: () => t("Buttons"),
  label: () => t("Labels"), title: () => t("Titles"), elegant: () => t("Elegant"), neon: () => t("Neon"), fun: () => t("Fun"),
  essential: () => t("Essential"), highlight: () => t("Highlight"), animated: () => t("Animated"), glow: () => t("Glow"), "Word Highlight": () => t("Word Highlight"), Pop: () => t("Pop"), Clean: () => t("Clean"), Soft: () => t("Soft"), Typewriter: () => t("Typewriter"), Bold: () => t("Bold"), Playful: () => t("Playful"),
  camera: () => t("Camera feel"), entrance: () => t("Entrance"), exit: () => t("Exit"), frame: () => t("Frame"), collage: () => t("Collage"),
  Mood: () => t("Mood"), Seasonal: () => t("Seasonal"), Promo: () => t("Promo"),
  In: () => t("In"), Out: () => t("Out"), Emphasis: () => t("Emphasis"), "Word by Word": () => t("Word by Word"), minimal: () => t("Minimal"), talking: () => t("Talking"), energetic: () => t("Energetic"),
};
export const groupName = (id: string) => GROUP_NAMES[id]?.() ?? id[0].toUpperCase() + id.slice(1);
export const groupOf = (i: Pick<LibraryItem, "group" | "category">) => i.group ?? i.category;

/** Star that saves an item for every project. Sits in a corner of its tile, or at the end of its row. */
export function SaveButton({ kind, id, name }: { kind: LibraryKind; id: string; name: string }) {
  const saved = useLive().appState?.saved?.[kind]?.includes(id) ?? false;
  const label = saved ? t("Remove {name} from Saved", { name }) : t("Save {name}", { name });
  return (
    <button
      type="button"
      className={`save-item${saved ? " on" : ""}`}
      aria-pressed={saved}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        void live.run("saveLibraryItem", { kind, id, saved: !saved });
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <EditorIcon name="star" size={14} filled={saved} />
    </button>
  );
}

/**
 * The browser every look and sound shares: search, All / Saved / Recent, and the catalog's groups.
 * `children` draws the items that are left, in order.
 */
export function Library<T extends LibraryItem>({ kind, items, actions, children }: { kind: LibraryKind; items: readonly T[]; /** Buttons above the list, such as None and Apply to all. */ actions?: ReactNode; children: (items: T[]) => ReactNode }) {
  const app = useLive().appState;
  const [query, setQuery] = useState("");
  const [view, setView] = useState("all");
  const groups = useMemo(() => [...new Set(items.filter((i) => i.id !== "none").map(groupOf))], [items]);
  const listed = view === "saved" || view === "recent" ? (app?.[view]?.[kind] ?? []) : null;
  const q = query.trim();
  const shown = (listed ? listed.flatMap((id) => items.find((i) => i.id === id) ?? []) : items.filter((i) => i.id !== "none" && (view === "all" || groupOf(i) === view)))
    .filter((i) => !q || matchesSearch({ ...i, data: null }, q) || groupName(groupOf(i)).toLowerCase().includes(q.toLowerCase()));
  const chip = (id: string, label: string) => (
    <button key={id} className={view === id ? "on" : ""} aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>
  );
  return (
    <div className="library" data-library={kind}>
      <label className="dock-search">
        <EditorIcon name="search" size={14} />
        <input type="search" aria-label={t("Search")} placeholder={t("Search")} value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="chips library-groups" role="group" aria-label={t("Groups")}>
        {chip("all", t("All"))}
        {chip("saved", t("Saved"))}
        {chip("recent", t("Recent"))}
        {groups.length > 1 && groups.map((g) => chip(g, groupName(g)))}
      </div>
      {actions}
      {shown.length ? children(shown) : (
        <div className="library-empty">
          <EditorIcon name={view === "saved" ? "star" : view === "recent" ? "history" : "search"} />
          <span>{q ? t("Nothing matches your search") : view === "saved" ? t("Tap the star on an item to keep it here") : view === "recent" ? t("What you use shows up here") : t("Nothing here yet")}</span>
        </div>
      )}
    </div>
  );
}
