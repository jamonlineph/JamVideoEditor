import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  CAPTION_STYLES,
  FONTS,
  TEXT_PRESETS,
  TEXT_ACCENTS,
  TEXT_TEXTURES,
  captionText,
  defaultTextStyle,
  fontStack,
  usesStandIn,
  isHexColor,
  isVisibleHexColor,
  resolveCaptionStyle,
  type CaptionElement,
  type TextElement,
  type TextStyle,
} from "@jamcut/core";
import { ipcRenderer } from "electron";
import { live, useLive } from "./live.js";
import { EditorIcon } from "./EditorIcon.js";
import { importFontFiles, refreshUserFonts, userFonts, useUserFonts } from "./userFonts.js";
import { ui, useUi, type UiState } from "./uiStore.js";
import { TextAnimationSettings } from "./inspector/TextAnimationSettings.js";
import { t } from "./i18n.js";
import { groupName, groupOf } from "./Library.js";
import { sampleStyle } from "./textSample.js";

/** The picker's groups, in the order they are shown. */
const FONT_CATEGORIES: Record<string, () => string> = {
  sans: () => t("Sans serif"), serif: () => t("Serif"), slab: () => t("Slab serif"), display: () => t("Display"), comic: () => t("Comic"), handwritten: () => t("Handwritten"),
  script: () => t("Script"), mono: () => t("Typewriter"), retro: () => t("Retro"), blackletter: () => t("Blackletter"), seasonal: () => t("Seasonal"), languages: () => t("Languages"),
};
const fontGroupName = (id: string) => FONT_CATEGORIES[id]?.() ?? id;
const WEIGHTS: Record<number, string> = { 100: "Thin", 200: "Extra Light", 300: "Light", 400: "Regular", 500: "Medium", 600: "Semi Bold", 700: "Bold", 800: "Extra Bold", 900: "Black" };
const FEATURED_TITLES = new Set(["classic", "headline", "label_pill", "lower_third", "super_serious", "hot_take", "pool_party", "bubble_float"]);
const FEATURED_CAPTIONS = new Set(["default", "bold", "simple", "word_highlight_box_v3", "highlighter", "karaoke", "short_pop", "ghosted_fade_in"]);
const installedFonts = new Map<string, boolean>();

function systemFontAvailable(family: string): boolean {
  if (usesStandIn(family)) return false;
  const cached = installedFonts.get(family);
  if (cached !== undefined) return cached;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return true;
  const measure = (font: string) => {
    ctx.font = `48px ${font}`;
    const metrics = ctx.measureText("MWiilQ .AaJy 01234");
    return `${metrics.width}/${metrics.actualBoundingBoxAscent}/${metrics.actualBoundingBoxDescent}`;
  };
  const available = ["monospace", "serif", "sans-serif"].some((fallback) => measure(`"${family.replace(/["\\]/g, "")}", ${fallback}`) !== measure(fallback));
  installedFonts.set(family, available);
  return available;
}

type StylingElement = TextElement | CaptionElement;
type StylePatch = Partial<TextStyle>;
type NumericKey = { [K in keyof TextStyle]: TextStyle[K] extends number ? K : never }[keyof TextStyle] & keyof TextStyle;
type PreviewControl<T> = { label: string; value: T; preview: (value: T) => void; commit: (value: T) => void; cancel: () => void };

function ShortSample({ sample, style }: { sample: string; style: CSSProperties }) {
  return <span className="text-style-sample" dir="auto" style={style}>{sample}</span>;
}

function FontPicker({ sample, style, onPick, onPickUser }: { sample: string; style: TextStyle; onPick: (font: (typeof FONTS)[number]) => void; onPickUser: (family: string) => void }) {
  const [open, setOpen] = useState(false);
  const mine = useUserFonts();
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    setQuery("");
    trigger.current?.focus();
  };
  const words = query.toLowerCase().trim().split(/\s+/);
  const matches = FONTS.filter((font) =>
    (!group || (font.data.builtIn && font.category === group)) &&
    // A system font this device does not have is only its stand-in, which is listed under its own name.
    (font.data.builtIn || font.data.family === style.fontFamily || systemFontAvailable(font.data.family)) &&
    words.every((word) => `${font.name} ${fontGroupName(font.category)} ${font.category} ${font.tags?.join(" ") ?? ""}`.toLowerCase().includes(word)));
  const sections = [
    ...Object.keys(FONT_CATEGORIES).map((id) => ({ id, name: fontGroupName(id), fonts: matches.filter((f) => f.data.builtIn && f.category === id) })),
    { id: "system", name: t("System fonts · may vary by device"), fonts: matches.filter((f) => !f.data.builtIn) },
  ].filter((section) => section.fonts.length > 0);
  const myFamilies = [...new Set(mine.map((f) => f.family))].filter((family) => words.every((word) => family.toLowerCase().includes(word)));
  const currentFont = FONTS.find((font) => font.data.family === style.fontFamily);
  const currentFallback = !currentFont?.data.builtIn && !mine.some((f) => f.family === style.fontFamily) && !systemFontAvailable(style.fontFamily);
  const addFonts = async () => {
    setAdding(true);
    try {
      const files = (await ipcRenderer.invoke("pick-files", { title: "Add fonts", extensions: ["ttf", "otf", "woff", "woff2"], multi: true })) as string[];
      if (!files.length) return;
      const families = await importFontFiles(files);
      live.toast("info", families.length === 1 ? `Added ${families[0]}` : `Added ${families.length} fonts`);
      if (families[0]) {
        onPickUser(families[0]);
        close();
      }
    } catch (error) {
      live.toast("error", (error as Error).message);
    } finally {
      setAdding(false);
    }
  };
  return (
    <div className="text-style-font" onKeyDown={(event) => {
      if (open && event.key === "Escape") {
        event.stopPropagation();
        close();
      }
    }}>
      <button type="button" className="text-style-font-trigger" aria-label={`Font, ${style.fontFamily}${currentFallback ? ", using fallback" : ""}`} aria-expanded={open} aria-controls={open ? listId : undefined} ref={trigger} onClick={() => {
        if (open) return close();
        setOpen(true);
        void refreshUserFonts().catch(() => {});
      }}>
        <span>{t("Font")}</span>
        <ShortSample sample={`${style.fontFamily}${currentFallback ? " · Fallback" : ""}`} style={{ fontFamily: fontStack(style.fontFamily) }} />
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div id={listId} className="text-style-font-picker">
          <input type="search" aria-label={t("Search fonts")} placeholder={t("Search fonts")} value={query} onChange={(event) => setQuery(event.target.value)} autoFocus />
          <div className="chips">
            <button type="button" className={group ? "" : "on"} aria-pressed={!group} onClick={() => setGroup(null)}>{t("All")}</button>
            {Object.keys(FONT_CATEGORIES).map((id) => <button type="button" key={id} className={group === id ? "on" : ""} aria-pressed={group === id} onClick={() => setGroup(id)}>{fontGroupName(id)}</button>)}
          </div>
          <div className="text-style-font-list">
            {matches.length === 0 && (group || myFamilies.length === 0) && <p className="muted small" role="status">{t("No matching fonts")}</p>}
            {!group && (myFamilies.length > 0 || !query) && <div role="group" aria-label={t("Your fonts")}>
              <div className="section-title">{t("Your fonts")}</div>
              {myFamilies.length === 0 && <p className="muted small text-style-font-hint">{t("Add .ttf, .otf, .woff or .woff2 files. They are kept in the workspace, so exports use them too.")}</p>}
              {myFamilies.map((family) => (
                <div className="user-font-row" key={`mine-${family}`}>
                  <button type="button" aria-label={family} aria-pressed={family === style.fontFamily} onClick={() => { onPickUser(family); close(); }}>
                    <span>{family}</span>
                    <ShortSample sample={sample} style={{ fontFamily: `"${family.replace(/"/g, "")}", sans-serif` }} />
                  </button>
                  <button
                    type="button"
                    className="icon ghost danger user-font-remove"
                    title={t("Remove font")}
                    aria-label={t("Remove font")}
                    onClick={() => {
                      void live.run("removeFont", { family }).then(() => refreshUserFonts().catch(() => {}));
                    }}
                  >
                    <EditorIcon name="delete" size={13} />
                  </button>
                </div>
              ))}
            </div>}
            {sections.map(({ id, name, fonts }) => {
              return (
                <div key={id} role="group" aria-label={name}>
                  <div className="section-title">{name}</div>
                  {fonts.map((font) => {
                    const fallback = !font.data.builtIn && !systemFontAvailable(font.data.family);
                    return <button type="button" key={font.id} aria-label={`${font.name}${fallback ? ", using fallback" : ""}`} aria-pressed={font.data.family === style.fontFamily} onClick={() => { onPick(font); close(); }}>
                      <span title={fallback ? "This device uses a fallback for this font" : undefined}>{font.name}{fallback && <small>{t("Fallback")}</small>}</span>
                      <ShortSample sample={sample} style={{ fontFamily: fontStack(font.data.family) }} />
                    </button>;
                  })}
                </div>
              );
            })}
          </div>
          <div className="text-style-font-footer">
            <button type="button" className="ghost small" disabled={adding} onClick={() => void addFonts()}>{adding ? "Adding…" : "+ Add font file"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function PrecisionControl({ label, value, min, max, step, scale = 1, preview, commit, cancel }: PreviewControl<number> & { min: number; max: number; step: number; scale?: number }) {
  const rangeId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const position = Number((value * scale).toFixed(5));
  const number = (candidate: string) => candidate.trim() === "" ? NaN : Number(candidate);
  const clamp = (candidate: number) => Math.max(min, Math.min(max, candidate));
  const update = (next: string) => {
    pending.current = next;
    setDraft(next);
    const raw = number(next);
    if (Number.isFinite(raw) && raw >= min && raw <= max) preview(raw / scale);
    else cancel();
  };
  const finish = () => {
    const next = pending.current === null ? NaN : number(pending.current);
    pending.current = null;
    setDraft(null);
    if (Number.isFinite(next) && clamp(next) !== position) commit(clamp(next) / scale);
    else cancel();
  };
  const discard = () => {
    pending.current = null;
    setDraft(null);
    cancel();
  };
  return (
    <div className="text-style-control" onKeyDown={(event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        discard();
      }
    }}>
      <label htmlFor={rangeId}>{label}</label>
      <input id={rangeId} type="range" min={min} max={max} step={step} value={draft === null || !Number.isFinite(number(draft)) ? position : clamp(number(draft))}
        onChange={(event) => update(event.currentTarget.value)} onPointerUp={finish} onPointerCancel={discard} onKeyUp={(event) => { if (event.key !== "Escape") finish(); }} onBlur={() => { if (pending.current !== null) finish(); }} />
      <input aria-label={`${label} value`} type="number" min={min} max={max} step={step} value={draft ?? position} onChange={(event) => update(event.currentTarget.value)} onBlur={() => { if (pending.current !== null) finish(); }} onKeyDown={(event) => { if (event.key === "Enter") finish(); }} />
    </div>
  );
}

function ColorControl({ label, value, preview, commit, cancel }: PreviewControl<string>) {
  const colorId = useId();
  const hexId = useId();
  const color = useRef<HTMLInputElement>(null);
  const pending = useRef<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const update = (next: string) => {
    pending.current = next;
    setDraft(next);
    if (isHexColor(next)) preview(next.toUpperCase());
    else cancel();
  };
  const discard = () => {
    pending.current = null;
    setDraft(null);
    cancel();
  };
  const finish = () => {
    const next = pending.current?.toUpperCase();
    pending.current = null;
    setDraft(null);
    if (next && isHexColor(next) && next !== value.toUpperCase()) commit(next);
    else cancel();
  };
  // A native color picker can emit many input events before its single change event.
  useEffect(() => {
    const input = color.current!;
    input.addEventListener("change", finish);
    return () => input.removeEventListener("change", finish);
  });
  return (
    <div className="text-style-control text-style-color" onKeyDown={(event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        discard();
      }
    }}>
      <label htmlFor={colorId}>{label}</label>
      <input ref={color} id={colorId} type="color" value={isHexColor(draft ?? "") ? draft!.slice(0, 7) : value.slice(0, 7)} onInput={(event) => update(event.currentTarget.value.toUpperCase() + value.slice(7))} onChange={() => {}} />
      <input id={hexId} aria-label={`${label} hex`} type="text" value={draft ?? value} maxLength={9} spellCheck={false} onChange={(event) => update(event.currentTarget.value)} onBlur={() => { if (pending.current !== null) finish(); }} onKeyDown={(event) => { if (event.key === "Enter") finish(); }} />
    </div>
  );
}

function StyleSection({ label, children, status }: { label: string; children: ReactNode; status?: string }) {
  return (
    <details className="text-style-section">
      <summary>{label}{status && <span>{status}</span>}</summary>
      {children}
    </details>
  );
}

function Presets({ caption, active, sample, onPick }: { caption: boolean; active?: string; sample: string; onPick: (id: string) => void }) {
  const [browseAll, setBrowseAll] = useState(false);
  const [category, setCategory] = useState("");
  const presets = caption ? CAPTION_STYLES : TEXT_PRESETS;
  const categories = [...new Set(presets.map(groupOf))];
  const featured = caption ? FEATURED_CAPTIONS : FEATURED_TITLES;
  const visible = browseAll ? presets.filter((preset) => !category || groupOf(preset) === category) : presets.filter((preset) => featured.has(preset.id));
  return (
    <StyleSection label={t("Presets")} status={presets.find((preset) => preset.id === active)?.name ?? "Custom"}>
      {browseAll && <select aria-label={t("Preset category")} value={category} onChange={(event) => setCategory(event.currentTarget.value)}>
        <option value="">{t("All styles")}</option>
        {categories.map((key) => <option key={key} value={key}>{groupName(key)}</option>)}
      </select>}
      <div className="text-style-presets">
        {visible.map((preset) => {
          const { data } = preset;
          const { style } = data;
          let foreground = style.color;
          let background = style.backgroundColor;
          if ("mode" in data && "highlightColor" in data && typeof data.highlightColor === "string" && ["word", "karaoke", "box", "pop", "marker"].includes(data.mode as string)) {
            if (data.mode === "box" || data.mode === "marker") background = data.highlightColor;
            else foreground = data.highlightColor;
          }
          return (
            <button type="button" key={preset.id} aria-label={`Apply ${preset.name} preset`} aria-pressed={active === preset.id} onClick={() => onPick(preset.id)}>
              <ShortSample sample={style.uppercase ? sample.toUpperCase() : sample} style={{ ...sampleStyle(style), textTransform: undefined, ...(!style.gradient && { color: foreground, backgroundColor: background }) }} />
              <span>{preset.name}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="ghost" onClick={() => setBrowseAll(!browseAll)}>{browseAll ? "Show featured" : "Browse all"}</button>
    </StyleSection>
  );
}

/** Gradient, more shadows, second outline, texture and leaning letters. Taking one off sends null. */
function RichStyle({ style, title, preview, setStyle, cancel }: { style: TextStyle; title: boolean; preview: (patch: StylePatch) => void; setStyle: (patch: StylePatch) => void; cancel: () => void }) {
  const control = <T,>(label: string, value: T, patch: (value: T) => StylePatch): PreviewControl<T> => ({ label, value, preview: (v) => preview(patch(v)), commit: (v) => setStyle(patch(v)), cancel });
  const { gradient, outerStroke, texture } = style;
  const shadows = style.extraShadows ?? [];
  const withShadow = (index: number, patch: Partial<(typeof shadows)[number]>) => ({ extraShadows: shadows.map((s, i) => (i === index ? { ...s, ...patch } : s)) });
  const withColor = (index: number, color: string) => ({ gradient: gradient && { ...gradient, colors: gradient.colors.map((c, i) => (i === index ? color : c)) } });
  const textures: Record<(typeof TEXT_TEXTURES)[number], string> = { grain: t("Grain"), fuzzy: t("Fuzzy"), drip: t("Drips"), metal: t("Metal"), scanlines: t("Scan lines"), ripple: t("Water"), gloss: t("Gloss"), stars: t("Stars"), bevel: t("Raised edges") };
  const accents: Record<(typeof TEXT_ACCENTS)[number], string> = { hearts: t("Hearts"), flowers: t("Flowers"), sparkles: t("Sparkles") };
  const leaning = !!(style.letterTilt || style.letterOffset);
  return (
    <>
      <StyleSection label={t("Gradient")} status={gradient ? t("On") : t("Off")}>
        <label className="text-style-effect-toggle"><input type="checkbox" checked={!!gradient} onChange={() => setStyle({ gradient: gradient ? null : { colors: ["#FFE14D", "#FF3B5C"], angle: 90 } })} />{t("Color the letters with a gradient")}</label>
        {gradient && <>
          {gradient.colors.map((color, i) => <ColorControl key={i} {...control(`${t("Color")} ${i + 1}`, color, (v) => withColor(i, v))} />)}
          <div className="text-style-toggles">
            {gradient.colors.length < 4 && <button type="button" onClick={() => setStyle({ gradient: { ...gradient, colors: [...gradient.colors, "#7C4DFF"] } })}>{t("Add color")}</button>}
            {gradient.colors.length > 2 && <button type="button" onClick={() => setStyle({ gradient: { ...gradient, colors: gradient.colors.slice(0, -1) } })}>{t("Remove color")}</button>}
          </div>
          <PrecisionControl {...control(t("Angle (°)"), gradient.angle, (angle) => ({ gradient: { ...gradient, angle } }))} min={-180} max={180} step={1} />
        </>}
      </StyleSection>
      <StyleSection label={t("Second outline")} status={outerStroke ? t("On") : t("Off")}>
        <label className="text-style-effect-toggle"><input type="checkbox" checked={!!outerStroke} onChange={() => setStyle({ outerStroke: outerStroke ? null : { color: "#FFFFFF", width: 0.08 } })} />{t("Show a second outline")}</label>
        {outerStroke && <>
          <ColorControl {...control(t("Color"), outerStroke.color, (color) => ({ outerStroke: { ...outerStroke, color } }))} />
          <PrecisionControl {...control(t("Width (%)"), outerStroke.width, (width) => ({ outerStroke: { ...outerStroke, width } }))} min={1} max={100} step={1} scale={100} />
        </>}
      </StyleSection>
      <StyleSection label={t("More shadows and glows")} status={shadows.length ? String(shadows.length) : t("Off")}>
        {shadows.map((s, i) => (
          <fieldset key={i} className="text-style-shadow">
            <legend>{i + 1}</legend>
            <ColorControl {...control(t("Color"), s.color, (color) => withShadow(i, { color }))} />
            <PrecisionControl {...control(t("Blur (%)"), s.blur, (blur) => withShadow(i, { blur }))} min={0} max={100} step={1} scale={100} />
            <PrecisionControl {...control(t("Horizontal (%)"), s.offsetX, (offsetX) => withShadow(i, { offsetX }))} min={-100} max={100} step={1} scale={100} />
            <PrecisionControl {...control(t("Vertical (%)"), s.offsetY, (offsetY) => withShadow(i, { offsetY }))} min={-100} max={100} step={1} scale={100} />
            <button type="button" className="ghost" onClick={() => setStyle({ extraShadows: shadows.length > 1 ? shadows.filter((_, j) => j !== i) : null })}>{t("Remove")}</button>
          </fieldset>
        ))}
        {shadows.length < 3 && <button type="button" onClick={() => setStyle({ extraShadows: [...shadows, { color: "#FF2EC4", blur: 0.3, offsetX: 0, offsetY: 0 }] })}>{t("Add a glow")}</button>}
      </StyleSection>
      <StyleSection label={t("Texture")} status={texture ? textures[texture.type] : t("Off")}>
        <div className="text-style-control text-style-select">
          <label htmlFor="text-style-texture">{t("Texture")}</label>
          <select id="text-style-texture" value={texture?.type ?? ""} onChange={(event) => setStyle({ texture: event.currentTarget.value ? { type: event.currentTarget.value as (typeof TEXT_TEXTURES)[number], amount: texture?.amount ?? 80 } : null })}>
            <option value="">{t("None")}</option>
            {TEXT_TEXTURES.map((type) => <option key={type} value={type}>{textures[type]}</option>)}
          </select>
        </div>
        {texture && <PrecisionControl {...control(t("Strength (%)"), texture.amount, (amount) => ({ texture: { ...texture, amount } }))} min={0} max={100} step={1} />}
      </StyleSection>
      <StyleSection label={t("Small drawings")} status={style.accents ? accents[style.accents.type] : t("Off")}>
        <div className="text-style-control text-style-select">
          <label htmlFor="text-style-accents">{t("Drawings at the corners")}</label>
          <select id="text-style-accents" value={style.accents?.type ?? ""} onChange={(event) => setStyle({ accents: event.currentTarget.value ? { type: event.currentTarget.value as (typeof TEXT_ACCENTS)[number], color: style.accents?.color ?? "#FF3B6F" } : null })}>
            <option value="">{t("None")}</option>
            {TEXT_ACCENTS.map((type) => <option key={type} value={type}>{accents[type]}</option>)}
          </select>
        </div>
        {style.accents && <ColorControl {...control(t("Color"), style.accents.color, (color) => ({ accents: style.accents && { ...style.accents, color } }))} />}
      </StyleSection>
      <StyleSection label={t("Playful letters")} status={leaning ? t("On") : t("Off")}>
        <PrecisionControl {...control(t("Tilt (°)"), style.letterTilt ?? 0, (v) => ({ letterTilt: v || null }))} min={-45} max={45} step={1} />
        <PrecisionControl {...control(t("Up and down (%)"), style.letterOffset ?? 0, (v) => ({ letterOffset: v || null }))} min={-50} max={50} step={1} scale={100} />
      </StyleSection>
      <StyleSection label={t("Line under the text")} status={style.rule ? t("On") : t("Off")}>
        <label className="text-style-effect-toggle"><input type="checkbox" checked={!!style.rule} onChange={() => setStyle({ rule: style.rule ? null : { color: style.color.slice(0, 7), width: 0.04 } })} />{t("Show a line under the text")}</label>
        {style.rule && <>
          <ColorControl {...control(t("Color"), style.rule.color, (color) => ({ rule: { ...style.rule!, color } }))} />
          <PrecisionControl {...control(t("Width (%)"), style.rule.width, (width) => ({ rule: { ...style.rule!, width } }))} min={1} max={30} step={1} scale={100} />
        </>}
      </StyleSection>
      {title && <StyleSection label={t("First word")} status={style.leadCaps ? t("On") : t("Off")}>
        <label className="text-style-effect-toggle"><input type="checkbox" checked={!!style.leadCaps} onChange={() => setStyle({ leadCaps: style.leadCaps ? null : true })} />{t("Small capitals for the first word")}</label>
      </StyleSection>}
    </>
  );
}

/** Ready colors, for one tap. */
const SWATCHES = ["#FFFFFF", "#000000", "#FFE14D", "#FF9F1C", "#FF3B5C", "#FF2EC4", "#7C4DFF", "#2F80ED", "#25D9C7", "#39D353"];
function Swatches({ label, value, onPick }: { label: string; value: string; onPick: (color: string) => void }) {
  return (
    <div className="text-style-swatches" role="group" aria-label={label}>
      {SWATCHES.map((color) => <button key={color} type="button" title={color} aria-label={color} aria-pressed={value.toUpperCase() === color} onClick={() => onPick(color)}><span style={{ background: color }} /></button>)}
    </div>
  );
}

/** Looks kept for later, in every project. */
function SavedStyles({ element, ids }: { element: StylingElement; ids: string[] }) {
  const styles = useLive().appState?.textStyles ?? [];
  const [name, setName] = useState<string | null>(null);
  const save = () => {
    if (!name?.trim()) return;
    void live.run("saveTextStyle", { elementId: element.id, name: name.trim() }).then((r) => r && setName(null));
  };
  return (
    <div className="saved-styles" role="group" aria-label={t("Saved styles")}>
      <div className="row">
        <b className="grow">{t("Saved styles")}</b>
        {name === null && <button type="button" className="ghost" onClick={() => setName("")}><EditorIcon name="star" size={14} /> {t("Save this style")}</button>}
      </div>
      {name !== null && (
        <div className="row">
          <input autoFocus type="text" maxLength={60} aria-label={t("Style name")} placeholder={t("Style name")} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") setName(null);
          }} />
          <button type="button" className="primary" disabled={!name.trim()} onClick={save}>{t("Save")}</button>
          <button type="button" className="icon ghost" title={t("Cancel")} aria-label={t("Cancel")} onClick={() => setName(null)}><EditorIcon name="close" size={14} /></button>
        </div>
      )}
      {styles.map((saved) => (
        <div className="user-font-row" key={saved.id}>
          <button type="button" aria-label={t("Use {name}", { name: saved.name })} onClick={() => void live.run("applyTextStyle", { styleId: saved.id, elementIds: ids })}>
            <span>{saved.name}</span>
            <ShortSample sample={saved.style.uppercase ? "ABC" : "Abc"} style={{ ...sampleStyle(saved.style), textTransform: undefined }} />
          </button>
          <button type="button" className="icon ghost danger user-font-remove" title={t("Remove {name}", { name: saved.name })} aria-label={t("Remove {name}", { name: saved.name })} onClick={() => void live.run("removeTextStyle", { styleId: saved.id })}><EditorIcon name="delete" size={13} /></button>
        </div>
      ))}
    </div>
  );
}

function CaptionLayoutSection({ el, ids }: { el: CaptionElement; ids: string[] }) {
  const set = (patch: Record<string, unknown>) => void live.run("setCaptionLayout", { elementIds: ids, ...patch });
  const place = (patch: Record<string, unknown>) => void live.run("setTextPosition", { elementIds: ids, ...patch });
  const count = (key: "wordsPerLine" | "linesPerPage", label: string, max: number) => (
    <div className="text-style-control text-style-select">
      <label htmlFor={`caption-${key}`}>{label}</label>
      <select id={`caption-${key}`} value={el[key] ?? ""} onChange={(e) => set({ [key]: e.currentTarget.value ? Number(e.currentTarget.value) : null })}>
        <option value="">{t("From the style")}</option>
        {Array.from({ length: max }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
      </select>
    </div>
  );
  return (
    <>
      <label className="text-style-effect-toggle"><input type="checkbox" checked={el.highlightWords !== false} onChange={(e) => set({ highlightWords: e.currentTarget.checked })} />{t("Highlight the spoken word")}</label>
      {count("wordsPerLine", t("Words per line"), 8)}
      {count("linesPerPage", t("Lines per page"), 4)}
      <div className="text-style-toggles" role="group" aria-label={t("Position")}>
        <button type="button" aria-pressed={Math.abs(el.transform.y - 0.15) < 1e-3} onClick={() => place({ preset: "top" })}>{t("Top")}</button>
        <button type="button" aria-pressed={Math.abs(el.transform.y - 0.5) < 1e-3} onClick={() => place({ preset: "center" })}>{t("Middle")}</button>
        <button type="button" aria-pressed={Math.abs(el.transform.y - 0.85) < 1e-3} onClick={() => place({ preset: "bottom" })}>{t("Bottom")}</button>
      </div>
      <PrecisionControl label={t("Height on screen (%)")} value={el.transform.y} min={0} max={100} step={1} scale={100} preview={() => {}} cancel={() => {}} commit={(y) => place({ y })} />
    </>
  );
}

/** Captions move as their style says. As a title, they can have any animation. */
function CaptionAnimation({ el }: { el: CaptionElement }) {
  return (
    <>
      <div className="muted small">{t("How captions appear comes with their preset, under Style.")}</div>
      <button type="button" onClick={() => void live.run("convertCaptionsToTitles", { elementIds: [el.id] })}>{t("Turn into a title")}</button>
      <div className="muted small">{t("A title can have animations. Word by Word ones follow the voice.")}</div>
    </>
  );
}

/** Style, animation, effects and voice of a title or caption. `speech` is what the last tab shows. */
export function TextStylePanel({ element, selectedIds = [element.id], captionIds, speech }: { element: StylingElement; selectedIds?: string[]; captionIds: string[]; speech?: ReactNode }) {
  const [allCaptions, setAllCaptions] = useState(false);
  const draft = useRef<UiState["textStyleDraft"]>(null);
  const caption = element.type === "caption" ? element : null;
  const style = element.type === "text" ? element.style : resolveCaptionStyle(element).style;
  const ids = caption && allCaptions ? captionIds : selectedIds;
  const sample = (element.type === "text" ? element.text : captionText(element)).replace(/\s+/g, " ").trim() || "Aa";
  const font = FONTS.find((item) => item.data.family === style.fontFamily);
  const weights = [...new Set([...(font?.data.weights ?? [400, 700]), style.fontWeight])].sort((a, b) => a - b);
  const outline = isVisibleHexColor(style.strokeColor) && style.strokeWidth > 0;
  const shadow = isVisibleHexColor(style.shadowColor);
  const background = isVisibleHexColor(style.backgroundColor);
  const clearDraft = useCallback(() => {
    if (draft.current && ui.get().textStyleDraft === draft.current) ui.set({ textStyleDraft: null });
    draft.current = null;
  }, []);
  useEffect(() => clearDraft, [clearDraft]);
  const preview = (patch: StylePatch, highlightColor?: string) => {
    draft.current = { elementIds: ids, patch, highlightColor };
    ui.set({ textStyleDraft: draft.current });
  };
  const commit = async (tool: string, args: Record<string, unknown>) => {
    const current = draft.current;
    await live.run(tool, args);
    if (draft.current === current) clearDraft();
  };
  const setStyle = (patch: StylePatch) => void commit("setTextStyle", { elementIds: ids, ...patch });
  const pickFont = (next: (typeof FONTS)[number]) => {
    const { family, italic, weights: available } = next.data;
    const weight = available.reduce((closest, candidate) => Math.abs(candidate - style.fontWeight) < Math.abs(closest - style.fontWeight) ? candidate : closest);
    setStyle({ fontFamily: family, fontWeight: weight, ...(italic === false ? { italic: false } : {}) });
  };
  const pickUserFont = (family: string) => {
    // Keep the weight when the family covers it (variable fonts); otherwise use the nearest file's weight.
    const weights = userFonts().filter((f) => f.family === family).flatMap((f) => {
      const [lo, hi = lo] = f.weight.split(/\s+/).map(Number);
      return style.fontWeight >= lo && style.fontWeight <= hi ? [style.fontWeight] : [lo, hi];
    });
    const weight = weights.length ? weights.reduce((a, b) => Math.abs(b - style.fontWeight) < Math.abs(a - style.fontWeight) ? b : a) : style.fontWeight;
    setStyle({ fontFamily: family, fontWeight: weight });
  };
  const numberProps = (key: NumericKey, label: string): PreviewControl<number> => ({ label, value: style[key], preview: (value) => preview({ [key]: value }), commit: (value) => setStyle({ [key]: value }), cancel: clearDraft });
  const colorProps = (key: "color" | "strokeColor" | "shadowColor" | "backgroundColor", label: string): PreviewControl<string> => ({ label, value: style[key] ?? "#000000", preview: (value) => preview({ [key]: value }), commit: (value) => setStyle({ [key]: value }), cancel: clearDraft });
  const pickPreset = (id: string) => {
    if (caption) void commit("setCaptionStyle", { elementIds: ids, styleId: id, usePresetHighlight: true });
    else void commit("applyTextPreset", { elementId: element.id, presetId: id, replaceStyle: true });
  };
  const captionPreset = caption && CAPTION_STYLES.find((preset) => preset.id === caption.styleId);
  const titlePreset = element.type === "text" && TEXT_PRESETS.find((preset) => preset.id === element.presetId);
  const titleBaseline = defaultTextStyle(titlePreset ? titlePreset.data.style : undefined);
  const titleModified = Object.keys({ ...style, ...titleBaseline }).some((key) => JSON.stringify(style[key as keyof TextStyle]) !== JSON.stringify(titleBaseline[key as keyof TextStyle]));
  const modified = caption ? Object.keys(caption.styleOverrides).length > 0 || Boolean(captionPreset && caption.highlightColor !== captionPreset.data.highlightColor) : titleModified;
  const activePreset = modified || ids.length > 1 ? undefined : caption ? caption.styleId : element.type === "text" ? element.presetId : undefined;

  const tab = useUi("textTab");
  const tabs: [UiState["textTab"], string][] = [["style", t("Style")], ["animation", t("Animation")], ["effects", t("Effects")], ["speech", t("Voice")]];
  return (
    <div className="text-style-panel">
      <div className="segmented text-tabs" role="tablist" aria-label={t("Text settings")}>
        {tabs.map(([id, label]) => <button key={id} type="button" role="tab" className={tab === id ? "on" : ""} aria-selected={tab === id} onClick={() => ui.set({ textTab: id })}>{label}</button>)}
      </div>
      {caption && captionIds.length > selectedIds.length && (
        <fieldset className="text-style-scope">
          <legend>{t("Apply to")}</legend>
          <label><input type="radio" name="caption-style-scope" checked={!allCaptions} onChange={() => { clearDraft(); setAllCaptions(false); }} />{selectedIds.length === 1 ? t("This caption") : t("Selected captions")}</label>
          <label><input type="radio" name="caption-style-scope" checked={allCaptions} onChange={() => { clearDraft(); setAllCaptions(true); }} />{t("All captions")}</label>
        </fieldset>
      )}
      {tab === "style" && <>
        <SavedStyles element={element} ids={ids} />
      <Presets caption={!!caption} active={activePreset} sample={sample} onPick={pickPreset} />
      <FontPicker sample={sample} style={style} onPick={pickFont} onPickUser={pickUserFont} />
      <div className="text-style-control text-style-select">
        <label htmlFor="text-style-weight">{t("Weight")}</label>
        <select id="text-style-weight" value={style.fontWeight} onChange={(event) => setStyle({ fontWeight: Number(event.currentTarget.value) })}>
          {weights.map((weight) => <option key={weight} value={weight}>{WEIGHTS[weight] ?? weight}</option>)}
        </select>
      </div>
      <PrecisionControl {...numberProps("fontSizeNorm", "Size (%)")} min={0.1} max={100} step={0.1} scale={100} />
      <ColorControl {...colorProps("color", "Fill")} />
      <Swatches label={t("Fill swatches")} value={style.color} onPick={(color) => setStyle({ color })} />
      <div className="text-style-control text-style-select">
        <label htmlFor="text-style-align">{t("Alignment")}</label>
        <select id="text-style-align" value={style.align} onChange={(event) => setStyle({ align: event.currentTarget.value as TextStyle["align"] })}>
          <option value="left">{t("Left")}</option><option value="center">{t("Center")}</option><option value="right">{t("Right")}</option>
        </select>
      </div>
      <div className="text-style-toggles" role="group" aria-label={t("Text formatting")}>
        <button type="button" aria-pressed={style.italic} disabled={font?.data.italic === false} onClick={() => setStyle({ italic: !style.italic })}>{t("Italic")}</button>
        <button type="button" aria-pressed={style.underline} onClick={() => setStyle({ underline: !style.underline })}>{t("Underline")}</button>
        <button type="button" aria-pressed={style.uppercase} onClick={() => setStyle({ uppercase: !style.uppercase })}>{t("Uppercase")}</button>
      </div>
      {caption && <ColorControl label={t("Highlight")} value={caption.highlightColor} preview={(color) => preview({}, color)} cancel={clearDraft} commit={(color) => void commit("setCaptionHighlightColor", { elementIds: ids, color })} />}
      {caption && <CaptionLayoutSection el={caption} ids={ids} />}
      <StyleSection label={t("Spacing and wrapping")}>
        <PrecisionControl {...numberProps("letterSpacing", "Letter spacing (em)")} min={-1} max={2} step={0.01} />
        <PrecisionControl {...numberProps("lineHeight", "Line height (×)")} min={0.1} max={4} step={0.05} />
        <PrecisionControl {...numberProps("maxWidthNorm", "Max width (%)")} min={1} max={100} step={1} scale={100} />
      </StyleSection>
      </>}
      {tab === "animation" && (element.type === "text" ? <TextAnimationSettings el={element} /> : <CaptionAnimation el={element} />)}
      {tab === "effects" && <>
      <StyleSection label={t("Outline")} status={outline ? t("On") : t("Off")}>
        <label className="text-style-effect-toggle"><input type="checkbox" checked={outline} onChange={() => setStyle(outline ? { strokeColor: "#00000000" } : { strokeColor: isVisibleHexColor(style.strokeColor) ? style.strokeColor : "#000000", strokeWidth: style.strokeWidth || 0.08 })} />{t("Show outline")}</label>
        {outline && <><ColorControl {...colorProps("strokeColor", "Color")} /><PrecisionControl {...numberProps("strokeWidth", "Width (%)")} min={1} max={100} step={1} scale={100} /></>}
      </StyleSection>
      <StyleSection label={t("Shadow")} status={shadow ? t("On") : t("Off")}>
        <label className="text-style-effect-toggle"><input type="checkbox" checked={shadow} onChange={() => setStyle(shadow ? { shadowColor: "#00000000" } : { shadowColor: "#000000B3", ...(!style.shadowBlur && !style.shadowOffsetX && !style.shadowOffsetY ? { shadowBlur: 0.15, shadowOffsetY: 0.08 } : {}) })} />{t("Show shadow")}</label>
        {shadow && <>
          <ColorControl {...colorProps("shadowColor", "Color")} />
          <PrecisionControl {...numberProps("shadowBlur", "Blur (%)")} min={0} max={100} step={1} scale={100} />
          <PrecisionControl {...numberProps("shadowOffsetX", "Horizontal (%)")} min={-100} max={100} step={1} scale={100} />
          <PrecisionControl {...numberProps("shadowOffsetY", "Vertical (%)")} min={-100} max={100} step={1} scale={100} />
        </>}
      </StyleSection>
      <StyleSection label={t("Background")} status={background ? t("On") : t("Off")}>
        <label className="text-style-effect-toggle"><input type="checkbox" checked={background} onChange={() => setStyle({ backgroundColor: background ? "#00000000" : "#000000B3" })} />{t("Show background")}</label>
        {background && <>
          <ColorControl {...colorProps("backgroundColor", "Color")} />
          <PrecisionControl {...numberProps("backgroundPadding", "Padding (%)")} min={0} max={200} step={1} scale={100} />
          <PrecisionControl {...numberProps("backgroundCornerRadius", "Roundness (%)")} min={0} max={100} step={1} scale={100} />
          <label className="text-style-effect-toggle"><input type="checkbox" checked={!!style.backgroundCard} onChange={() => setStyle({ backgroundCard: style.backgroundCard ? null : true })} />{t("One background for all lines")}</label>
        </>}
      </StyleSection>
      <RichStyle title={!caption} style={style} preview={preview} setStyle={setStyle} cancel={clearDraft} />
      </>}
      {tab === "speech" && speech}
      {(tab === "style" || tab === "effects") && <button type="button" className="ghost text-style-reset" disabled={!modified && ids.length === 1} onClick={() => void commit("setTextStyle", { elementIds: ids, reset: true })}>{t("Reset style")}</button>}
    </div>
  );
}
