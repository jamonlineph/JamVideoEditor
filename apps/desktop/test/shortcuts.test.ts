import { describe, expect, it } from "vitest";
import { changeShortcut, readShortcutChanges, resetShortcut, shortcutKeys, shortcutProblem } from "@jamcut/core";
import { ACTION_GROUPS, actionFor, keyLabel, keyOf, SHORTCUT_MAPS, type ShortcutMapId } from "../src/ui/shortcuts.js";

const key = (k: string, mods: Partial<Record<"metaKey" | "ctrlKey" | "shiftKey" | "altKey", boolean>> = {}) => ({ key: k, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...mods });

describe("shortcut maps", () => {
  it("normalizes key events", () => {
    expect(keyOf(key(" "))).toBe("Space");
    expect(keyOf(key("Z", { metaKey: true, shiftKey: true }))).toBe("Meta+Shift+z");
    expect(keyOf(key("z", { ctrlKey: true }))).toBe("Meta+z");
    expect(keyOf(key("+", { metaKey: true }))).toBe("Meta+=");
  });

  it("has no conflicting bindings in any map", () => {
    for (const [id, map] of Object.entries(SHORTCUT_MAPS)) {
      const keys = Object.values(map.keys);
      expect(new Set(keys).size, id).toBe(keys.length);
    }
  });

  it("maps each editor's split key", () => {
    const split: Record<ShortcutMapId, ReturnType<typeof key>> = {
      edits: key("b", { metaKey: true }),
      capcut: key("b", { metaKey: true }),
      premiere: key("k", { metaKey: true }),
      finalcut: key("b", { metaKey: true }),
      resolve: key("\\", { metaKey: true }),
    };
    for (const [id, ev] of Object.entries(split)) expect(actionFor(id as ShortcutMapId, ev), id).toBe("split");
    expect(actionFor("edits", key("q"))).toBe("trimStartToPlayhead");
    expect(actionFor("edits", key("g"))).toBeNull();
  });

  it("binds copy/paste and the shortcuts sheet in every layout", () => {
    for (const id of Object.keys(SHORTCUT_MAPS) as ShortcutMapId[]) {
      expect(actionFor(id, key("c", { metaKey: true })), id).toBe("copy");
      expect(actionFor(id, key("v", { ctrlKey: true })), id).toBe("paste");
      expect(actionFor(id, key("?", { shiftKey: true })), id).toBe("showShortcuts");
    }
  });

  it("switches timeline tools in every layout", () => {
    for (const id of Object.keys(SHORTCUT_MAPS) as ShortcutMapId[]) {
      const keys = id === "premiere" ? ["v", "n", "c", "h"] : ["a", "t", "b", "h"];
      expect(keys.map((k) => actionFor(id, key(k))), id).toEqual(["toolSelect", "toolTrim", "toolBlade", "toolHand"]);
    }
    expect([key("g", { ctrlKey: true }), key("l", { ctrlKey: true }), key("e", { ctrlKey: true }), key("Enter")].map((k) => actionFor("edits", k))).toEqual(["group", "loop", "export", "playFromStart"]);
  });

  it("labels every action and renders keys for people", () => {
    const labelled = ACTION_GROUPS.flatMap((g) => g.actions.map(([a]) => a)).sort();
    expect(labelled).toEqual(Object.keys(SHORTCUT_MAPS.edits.keys).sort());
    expect(keyLabel("Meta+Shift+z", false)).toBe("Ctrl+Shift+Z");
    expect(keyLabel("Meta+z", true)).toBe("⌘Z");
    expect(keyLabel("Shift+ArrowRight", false)).toBe("Shift+→");
  });

  it("treats Delete and Backspace alike", () => {
    expect(actionFor("edits", key("Delete"))).toBe("delete");
    expect(actionFor("edits", key("Backspace"))).toBe("delete");
  });

  it("has no layout that uses a reserved key", () => {
    for (const [id, map] of Object.entries(SHORTCUT_MAPS) as [ShortcutMapId, (typeof SHORTCUT_MAPS)["edits"]][])
      for (const [action, k] of Object.entries(map.keys)) expect(shortcutProblem(id, {}, action as "split", k), `${id} ${action} ${k}`).toBeNull();
  });

  it("keeps the person's own keys as differences from each layout", () => {
    const moved = changeShortcut("edits", {}, "split", "s");
    expect(moved).toEqual({ edits: { split: "s" } });
    expect(actionFor("edits", key("s"), moved)).toBe("split");
    expect(actionFor("edits", key("b", { metaKey: true }), moved)).toBeNull();
    expect(actionFor("capcut", key("b", { metaKey: true }), moved)).toBe("split");
    // Back on its own key is no difference.
    expect(changeShortcut("edits", moved, "split", SHORTCUT_MAPS.edits.keys.split)).toEqual({});
  });

  it("finds conflicts and reserved keys, and resets one or all", () => {
    expect(shortcutProblem("edits", {}, "split", "a")).toEqual({ kind: "taken", by: "toolSelect" });
    expect(shortcutProblem("edits", {}, "split", "Delete")).toEqual({ kind: "taken", by: "delete" });
    for (const k of ["Escape", "Meta+w", "5", "F11", "Tab"]) expect(shortcutProblem("edits", {}, "split", k), k).toEqual({ kind: "reserved" });
    for (const k of ["", "Meta+", "Shift", "Dead", "Unidentified", "hello", "Meta+S"]) expect(shortcutProblem("edits", {}, "split", k), k).toEqual({ kind: "invalid" });
    // Taking a key leaves the other action without one.
    const taken = changeShortcut("edits", {}, "split", "a");
    expect(shortcutKeys("edits", taken)).toMatchObject({ split: "a", toolSelect: "" });
    expect(actionFor("edits", key("a"), taken)).toBe("split");
    // Resetting an action takes its key back from whatever has it.
    const back = resetShortcut("edits", taken, "toolSelect");
    expect(shortcutKeys("edits", back)).toMatchObject({ split: "", toolSelect: "a" });
    expect(resetShortcut("edits", back)).toEqual({});
  });

  it("ignores what it cannot use in a settings file", () => {
    expect(readShortcutChanges({ edits: { split: "s", nonsense: "x", copy: 4 }, other: { split: "s" } })).toEqual({ edits: { split: "s" } });
    for (const raw of [null, undefined, "x", { edits: "abc" }, { edits: null }]) expect(readShortcutChanges(raw)).toEqual({});
  });
});
