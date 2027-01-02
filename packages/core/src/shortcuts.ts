export type Action =
  | "playPause"
  | "split"
  | "delete"
  | "undo"
  | "redo"
  | "stepBack"
  | "stepForward"
  | "prevEdit"
  | "nextEdit"
  | "duplicate"
  | "zoomIn"
  | "zoomOut"
  | "toggleSnapping"
  | "toggleMagnet"
  | "goToStart"
  | "goToEnd"
  | "copy"
  | "cut"
  | "paste"
  | "selectAll"
  | "trimStartToPlayhead"
  | "trimEndToPlayhead"
  | "play"
  | "pause"
  | "jumpBack"
  | "jumpForward"
  | "showShortcuts"
  | "addMarker"
  | "toolSelect"
  | "toolTrim"
  | "toolBlade"
  | "toolHand"
  | "group"
  | "ungroup"
  | "loop"
  | "export"
  | "playFromStart";

export type ShortcutMapId = "edits" | "capcut" | "premiere" | "finalcut" | "resolve";

type BaseAction = Exclude<Action, keyof typeof COMMON_KEYS>;

/** Bindings every layout shares (they match all five editors closely enough). */
const COMMON_KEYS = {
  copy: "Meta+c",
  cut: "Meta+x",
  paste: "Meta+v",
  selectAll: "Meta+a",
  trimStartToPlayhead: "q",
  trimEndToPlayhead: "w",
  jumpBack: "j",
  pause: "k",
  play: "l",
  showShortcuts: "?",
  addMarker: "m",
  toolHand: "h",
  loop: "Meta+l",
  export: "Meta+e",
  playFromStart: "Enter",
} as const;

const withCommon = (keys: Record<BaseAction, string>): Record<Action, string> => ({ ...keys, ...COMMON_KEYS });

/** Keys are written as modifiers + key, e.g. "Meta+Shift+z", "Space", "ArrowLeft". */
export const SHORTCUT_MAPS: Record<ShortcutMapId, { name: string; keys: Record<Action, string> }> = {
  edits: {
    name: "Edits (default)",
    keys: withCommon({ playPause: "Space", split: "Meta+b", delete: "Backspace", undo: "Meta+z", redo: "Meta+Shift+z", stepBack: "ArrowLeft", stepForward: "ArrowRight", prevEdit: "ArrowUp", nextEdit: "ArrowDown", duplicate: "Meta+d", zoomIn: "Meta+=", zoomOut: "Meta+-", toggleSnapping: "n", toggleMagnet: "p", goToStart: "Home", goToEnd: "End", jumpForward: "Shift+ArrowRight", toolSelect: "a", toolTrim: "t", toolBlade: "b", group: "Meta+g", ungroup: "Meta+Shift+g" }),
  },
  capcut: {
    name: "CapCut",
    keys: withCommon({ playPause: "Space", split: "Meta+b", delete: "Backspace", undo: "Meta+z", redo: "Meta+Shift+z", stepBack: "ArrowLeft", stepForward: "ArrowRight", prevEdit: "ArrowUp", nextEdit: "ArrowDown", duplicate: "Meta+d", zoomIn: "Meta+=", zoomOut: "Meta+-", toggleSnapping: "n", toggleMagnet: "p", goToStart: "Home", goToEnd: "End", jumpForward: "Shift+ArrowRight", toolSelect: "a", toolTrim: "t", toolBlade: "b", group: "Meta+g", ungroup: "Meta+Shift+g" }),
  },
  premiere: {
    name: "Premiere Pro",
    keys: withCommon({ playPause: "Space", split: "Meta+k", delete: "Shift+Delete", undo: "Meta+z", redo: "Meta+Shift+z", stepBack: "ArrowLeft", stepForward: "ArrowRight", prevEdit: "ArrowUp", nextEdit: "ArrowDown", duplicate: "Meta+d", zoomIn: "=", zoomOut: "-", toggleSnapping: "s", toggleMagnet: "Meta+Shift+m", goToStart: "Home", goToEnd: "End", jumpForward: "Shift+ArrowRight", toolSelect: "v", toolTrim: "n", toolBlade: "c", group: "Meta+g", ungroup: "Meta+Shift+g" }),
  },
  finalcut: {
    name: "Final Cut Pro",
    keys: withCommon({ playPause: "Space", split: "Meta+b", delete: "Backspace", undo: "Meta+z", redo: "Meta+Shift+z", stepBack: "ArrowLeft", stepForward: "ArrowRight", prevEdit: "ArrowUp", nextEdit: "ArrowDown", duplicate: "Meta+d", zoomIn: "Meta+=", zoomOut: "Meta+-", toggleSnapping: "n", toggleMagnet: "p", goToStart: "Home", goToEnd: "End", jumpForward: "Shift+ArrowRight", toolSelect: "a", toolTrim: "t", toolBlade: "b", group: "Alt+g", ungroup: "Alt+Shift+g" }),
  },
  resolve: {
    name: "DaVinci Resolve",
    keys: withCommon({ playPause: "Space", split: "Meta+\\", delete: "Backspace", undo: "Meta+z", redo: "Meta+Shift+z", stepBack: "ArrowLeft", stepForward: "ArrowRight", prevEdit: "ArrowUp", nextEdit: "ArrowDown", duplicate: "Meta+d", zoomIn: "Meta+=", zoomOut: "Meta+-", toggleSnapping: "n", toggleMagnet: "Meta+Shift+m", goToStart: "Home", goToEnd: "End", jumpForward: "Shift+ArrowRight", toolSelect: "a", toolTrim: "t", toolBlade: "b", group: "Meta+g", ungroup: "Meta+Shift+g" }),
  },
};

/** The parts of a keyboard event that matter here. */
export interface KeyPress {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** Normalize a keyboard event to the map's notation. */
export function keyOf(e: KeyPress): string {
  const mods = [e.metaKey || e.ctrlKey ? "Meta" : "", e.altKey ? "Alt" : "", e.shiftKey ? "Shift" : ""].filter(Boolean);
  let key = e.key === " " ? "Space" : e.key;
  // "?" needs Shift on most layouts; write it without the modifier.
  if (key === "?") return [mods.includes("Meta") ? "Meta" : "", key].filter(Boolean).join("+");
  if (key.length === 1) key = key.toLowerCase();
  if (key === "+") key = "=";
  if (key === "_") key = "-";
  return [...mods, key].join("+");
}

/** Keys changed by the person, by layout: only what differs from it. An empty key means the action has none. */
export type ShortcutChanges = Partial<Record<ShortcutMapId, Partial<Record<Action, string>>>>;

/** The keys of a layout with the person's own changes. */
export function shortcutKeys(map: ShortcutMapId, changes?: ShortcutChanges): Record<Action, string> {
  return { ...SHORTCUT_MAPS[map].keys, ...changes?.[map] };
}

// Delete and Backspace are interchangeable on Mac keyboards.
const sameKey = (key: string) => (key === "Delete" ? "Backspace" : key);

/** Which action (if any) a key press triggers in the given map. */
export function actionFor(map: ShortcutMapId, e: KeyPress, changes?: ShortcutChanges): Action | null {
  const k = sameKey(keyOf(e));
  const found = (Object.entries(shortcutKeys(map, changes)) as [Action, string][]).find(([, key]) => key && sameKey(key) === k);
  return found?.[0] ?? null;
}

/** Keys a browser or the system keeps for itself, or that already mean something in the editor. */
const RESERVED = new Set([
  "Escape", "Tab", "Shift+Tab", "Meta+Tab", "Meta+Shift+Tab", "Alt+Tab", "Alt+Shift+Tab", "Alt+F4", "F5", "F11", "F12", "Meta+w", "Meta+Shift+w", "Meta+t", "Meta+Shift+t", "Meta+n", "Meta+Shift+n", "Meta+q", "Meta+Shift+q", "Meta+r", "Meta+Shift+r",
  // They cut a multicam clip to an angle.
  "1", "2", "3", "4", "5", "6", "7", "8", "9",
]);
const MODIFIERS = /^(Meta\+)?(Alt\+)?(Shift\+)?/;

/** Why an action cannot simply take a key: it is not one, it is reserved, or another action has it. */
export function shortcutProblem(map: ShortcutMapId, changes: ShortcutChanges | undefined, action: Action, key: string): { kind: "invalid" | "reserved" } | { kind: "taken"; by: Action } | null {
  const bare = key.replace(MODIFIERS, "");
  if (!bare || (bare.length > 1 && !/^(Space|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Escape|Tab|Arrow(Left|Right|Up|Down)|F\d{1,2})$/.test(bare)) || (bare.length === 1 && bare !== bare.toLowerCase())) return { kind: "invalid" };
  if (RESERVED.has(key)) return { kind: "reserved" };
  const by = (Object.entries(shortcutKeys(map, changes)) as [Action, string][]).find(([other, k]) => other !== action && k && sameKey(k) === sameKey(key));
  return by ? { kind: "taken", by: by[0] } : null;
}

/** The changes with an action on another key. Whatever had that key is left without one. */
export function changeShortcut(map: ShortcutMapId, changes: ShortcutChanges, action: Action, key: string): ShortcutChanges {
  const problem = key ? shortcutProblem(map, changes, action, key) : null;
  const wanted = { ...changes[map], [action]: key, ...(problem?.kind === "taken" && { [problem.by]: "" }) };
  return withDifferences(map, changes, wanted);
}

/** The changes with one action, or all of them, back on the layout's keys. */
export function resetShortcut(map: ShortcutMapId, changes: ShortcutChanges, action?: Action): ShortcutChanges {
  return action ? changeShortcut(map, changes, action, SHORTCUT_MAPS[map].keys[action]) : withDifferences(map, changes, {});
}

function withDifferences(map: ShortcutMapId, changes: ShortcutChanges, wanted: Partial<Record<Action, string>>): ShortcutChanges {
  const own = Object.fromEntries(Object.entries(wanted).filter(([a, k]) => a in SHORTCUT_MAPS[map].keys && typeof k === "string" && k !== SHORTCUT_MAPS[map].keys[a as Action]));
  const { [map]: _old, ...others } = changes;
  return Object.keys(own).length ? { ...others, [map]: own } : others;
}

/** What can be used of changes read from a file someone may have edited by hand. */
export function readShortcutChanges(raw: unknown): ShortcutChanges {
  let out: ShortcutChanges = {};
  if (raw && typeof raw === "object") for (const map of Object.keys(SHORTCUT_MAPS) as ShortcutMapId[]) out = withDifferences(map, out, (raw as ShortcutChanges)[map] ?? {});
  return out;
}

/** Labels for the settings list and the shortcuts sheet, grouped. */
export const ACTION_GROUPS: { title: string; actions: [Action, string][] }[] = [
  {
    title: "Playback",
    actions: [
      ["playPause", "Play / pause"],
      ["playFromStart", "Play from the start"],
      ["play", "Play"],
      ["pause", "Pause"],
      ["jumpBack", "Back 1 second"],
      ["jumpForward", "Forward 1 second"],
      ["stepBack", "Previous frame"],
      ["stepForward", "Next frame"],
      ["prevEdit", "Previous cut"],
      ["nextEdit", "Next cut"],
      ["goToStart", "Go to start"],
      ["goToEnd", "Go to end"],
      ["loop", "Loop on/off"],
    ],
  },
  {
    title: "Editing",
    actions: [
      ["split", "Split at playhead"],
      ["trimStartToPlayhead", "Trim start to playhead"],
      ["trimEndToPlayhead", "Trim end to playhead"],
      ["delete", "Delete"],
      ["duplicate", "Duplicate"],
      ["copy", "Copy"],
      ["cut", "Cut"],
      ["paste", "Paste at playhead"],
      ["selectAll", "Select all"],
      ["group", "Group clips"],
      ["ungroup", "Ungroup clips"],
      ["undo", "Undo"],
      ["redo", "Redo"],
    ],
  },
  {
    title: "Timeline",
    actions: [
      ["toolSelect", "Select tool"],
      ["toolTrim", "Trim tool"],
      ["toolBlade", "Blade tool"],
      ["toolHand", "Hand tool"],
      ["zoomIn", "Zoom in"],
      ["zoomOut", "Zoom out"],
      ["toggleSnapping", "Snapping on/off"],
      ["toggleMagnet", "Magnet on/off"],
      ["addMarker", "Add marker"],
      ["export", "Export"],
      ["showShortcuts", "Show shortcuts"],
    ],
  },
];

/** A key binding as people read it: ⌘ on a Mac, Ctrl+ elsewhere, arrows as symbols. */
export function keyLabel(key: string, mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)): string {
  return key
    .replace(/Meta\+/g, mac ? "⌘" : "Ctrl+")
    .replace(/Shift\+/g, mac ? "⇧" : "Shift+")
    .replace(/Arrow(Left|Right|Up|Down)/, (_m, d: string) => ({ Left: "←", Right: "→", Up: "↑", Down: "↓" })[d] ?? d)
    .replace(/(^|\+|⌘|⇧)([a-z])$/, (_m, pre: string, k: string) => pre + k.toUpperCase());
}
