import { type Element } from "@jamcut/core";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n.js";
import { live } from "../live.js";
import { run, Slider, Select, Title } from "./controls.js";

// Text editing, text-to-speech and caption word controls.

export function TextEdit({ text, onCommit }: { text: string; onCommit: (t: string) => void }) {
  const [v, setV] = useState(text);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setV(text);
  }, [text]);
  return (
    <textarea
      rows={4}
      style={{ width: "100%" }}
      value={v}
      onFocus={() => { focused.current = true; }}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        focused.current = false;
        if (v !== text && v.trim()) onCommit(v);
        else setV(text);
      }}
    />
  );
}

export function TtsPanel({ onSpeak }: { onSpeak: (voice: string, rate: number) => void }) {
  const [voices, setVoices] = useState<{ name: string; locale: string }[]>([]);
  const [voice, setVoice] = useState("");
  const [rate, setRate] = useState(180);
  useEffect(() => {
    void live.call<{ voices: { name: string; locale: string }[] }>("ttsVoices", { locale: "en" }).then((r) => setVoices(r.voices)).catch(() => {});
  }, []);
  return (
    <>
      <Select label={t("Voice")} value={voice} options={[["", "System default"], ...voices.map((v) => [v.name, `${v.name} (${v.locale})`] as [string, string])]} onChange={setVoice} />
      <Slider reset={180} label={t("Rate (wpm)")} value={rate} min={90} max={360} step={5} onCommit={setRate} />
      <button className="primary" onClick={() => onSpeak(voice, rate)}>
        {t("Generate voice")}
      </button>
    </>
  );
}

export function CaptionWords({ el }: { el: Extract<Element, { type: "caption" }> }) {
  const joined = el.words.map((w) => w.text).join(" ");
  const [text, setText] = useState(joined);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(joined);
  }, [joined]);
  return (
    <>
      <div className="row" style={{ flexWrap: "wrap", gap: 4 }}>
        {el.words.map((w) => (
          <span
            key={String(w.id)}
            className={`word${w.highlighted ? " on" : ""}`}
            title={t("Click to highlight · double-click to split before this word")}
            onClick={() => run("setCaptionHighlights", { elementId: el.id, wordIds: [w.id], highlighted: !w.highlighted })}
            onDoubleClick={() => run("splitCaption", { elementId: el.id, beforeWordId: w.id })}
          >
            {w.text}
          </span>
        ))}
      </div>
      <Title>{t("Edit text")}</Title>
      <textarea
        rows={3}
        style={{ width: "100%" }}
        value={text}
        onFocus={() => { focused.current = true; }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          focused.current = false;
          if (text !== joined && text.trim()) run("editCaption", { elementId: el.id, text });
          else setText(joined);
        }}
      />
      <div className="row" style={{ marginTop: 8, gap: 6, flexWrap: "wrap" }}>
        <button onClick={() => run("autoHighlightCaptions", { elementIds: [el.id] })}>
          {t("Auto-highlight")}
        </button>
        <button onClick={() => run("autoHighlightCaptions", { elementIds: [el.id], appendEmojis: true })}>
          {t("+ Auto emoji")}
        </button>
        <button onClick={() => run("generateCaptions", {})}>
          {t("Regenerate all captions")}
        </button>
      </div>
    </>
  );
}
