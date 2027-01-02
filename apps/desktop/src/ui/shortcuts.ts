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

/** Normalize a keyboard event to the map's notation. */
export function keyOf(e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">): string {
  const mods = [e.metaKey || e.ctrlKey ? "Meta" : "", e.altKey ? "Alt" : "", e.shiftKey ? "Shift" : ""].filter(Boolean);
  let key = e.key === " " ? "Space" : e.key;
  // "?" needs Shift on most layouts; write it without the modifier.
  if (key === "?") return [mods.includes("Meta") ? "Meta" : "", key].filter(Boolean).join("+");
  if (key.length === 1) key = key.toLowerCase();
  if (key === "+") key = "=";
  if (key === "_") key = "-";
  return [...mods, key].join("+");
}

/** Which action (if any) a key press triggers in the given map. */
export function actionFor(map: ShortcutMapId, e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">): Action | null {
  const k = keyOf(e);
  const keys = SHORTCUT_MAPS[map].keys;
  for (const [action, key] of Object.entries(keys) as [Action, string][]) if (key === k) return action;
  // Delete and Backspace are interchangeable on Mac keyboards.
  if (k === "Delete" || k === "Backspace") for (const [action, key] of Object.entries(keys) as [Action, string][]) if (key === (k === "Delete" ? "Backspace" : "Delete")) return action;
  return null;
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
