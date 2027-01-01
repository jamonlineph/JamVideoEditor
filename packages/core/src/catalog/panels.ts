import type { ElementType } from "../schema.js";
import type { CatalogItem } from "./types.js";

const VIS: ElementType[] = ["video", "image", "text", "caption", "shape", "sticker", "compound"];
const MEDIA: ElementType[] = ["video", "image"];
const SRC: ElementType[] = ["video", "audio"];
const COLORABLE: ElementType[] = ["video", "image", "adjustment", "sticker", "compound"];

/** The 43 inspector tool panels and the element types they apply to. */
const PANELS: [string, string, string, ElementType[], string[]][] = [
  ["transform", "Transform", "layout", VIS, ["setTransform", "getTransform"]],
  ["crop", "Crop", "layout", MEDIA, ["setCrop", "clearCrop"]],
  ["mask", "Mask", "layout", VIS, ["setMask"]],
  ["flip", "Flip", "layout", MEDIA, ["setFlip"]],
  ["opacity", "Opacity", "layout", [...VIS, "adjustment"], ["setOpacity"]],
  ["blend", "Blend", "layout", VIS, ["setBlendMode"]],
  ["splitScreen", "Split Screen", "layout", MEDIA, ["splitScreen"]],
  ["autoReframe", "Auto Reframe", "layout", MEDIA, ["autoReframe"]],
  ["stabilize", "Stabilize", "layout", ["video"], ["stabilizeClip"]],
  ["speed", "Speed", "time", SRC, ["setSpeed"]],
  ["speedCurve", "Speed Ramp", "time", SRC, ["setSpeedCurve"]],
  ["reverse", "Reverse", "time", SRC, ["setReversed"]],
  ["split", "Split", "edit", ["video", "image", "audio", "text", "caption", "shape", "sticker", "adjustment", "compound"], ["split", "splitAt"]],
  ["duplicate", "Duplicate", "edit", ["video", "image", "audio", "text", "caption", "shape", "sticker", "adjustment", "compound"], ["duplicate"]],
  ["delete", "Delete", "edit", ["video", "image", "audio", "text", "caption", "shape", "sticker", "adjustment", "compound"], ["delete"]],
  ["replace", "Replace", "edit", ["video", "image", "audio"], ["replaceElementMedia"]],
  ["keyframeEasing", "Keyframes", "edit", ["video", "image", "audio", "text", "caption", "shape", "sticker", "adjustment", "compound"], ["setTransformKeyframe", "setKeyframeEasing", "removeTransformKeyframe"]],
  ["volume", "Volume", "audio", SRC, ["setSound"]],
  ["voiceEnhance", "Voice Enhance", "audio", SRC, ["setVoiceEnhance"]],
  ["noiseReduction", "Noise Reduction", "audio", SRC, ["setVoiceEnhance"]],
  ["fade", "Fade", "audio", SRC, ["setFade"]],
  ["ducking", "Ducking", "audio", ["audio"], ["setDucking"]],
  ["extractAudio", "Extract Audio", "audio", ["video"], ["extractAudio"]],
  ["beats", "Beats", "audio", ["audio"], ["beatMarkers", "addBeatMarker", "setBeatDensity"]],
  ["adjust", "Adjust", "color", COLORABLE, ["setColorGrade"]],
  ["adjustPresets", "Adjust Presets", "color", COLORABLE, ["setColorGrade"]],
  ["colorWheels", "Color Wheels", "color", COLORABLE, ["setColorWheel"]],
  ["hsl", "HSL", "color", COLORABLE, ["setHSL"]],
  ["curves", "Curves", "color", COLORABLE, ["setCurve"]],
  ["filters", "Filters", "color", COLORABLE, ["applyFilter"]],
  ["lut", "Camera LUT", "color", COLORABLE, ["applyLUT"]],
  ["effects", "Effects", "effects", ["video", "image", "text", "caption", "shape", "sticker", "adjustment", "compound"], ["applyEffect"]],
  ["transitions", "Transitions", "effects", MEDIA, ["addTransition"]],
  ["cutout", "Cutout", "effects", MEDIA, ["trackObject", "addStickerFromCutout"]],
  ["subjectEffect", "Subject Effects", "effects", MEDIA, ["applySubjectEffect"]],
  ["textEdit", "Edit Text", "text", ["text"], ["editText"]],
  ["textStyle", "Text Style", "text", ["text", "caption"], ["setTextStyle"]],
  ["textFont", "Font", "text", ["text", "caption"], ["setTextFont"]],
  ["textAnimation", "Animation", "text", ["text"], ["setTextAnimation"]],
  ["textPreset", "Text Presets", "text", ["text"], ["applyTextPreset"]],
  ["textToSpeech", "Text to Speech", "text", ["text"], ["applyTextToSpeech"]],
  ["captionsTranscript", "Transcript", "captions", ["caption"], ["captions", "editCaption", "splitCaption", "mergeCaptions"]],
  ["captionStyle", "Caption Style", "captions", ["caption"], ["setCaptionStyle", "setCaptionHighlights", "setCaptionHighlightColor"]],
];

export const TOOL_PANELS: CatalogItem<{ appliesTo: ElementType[]; mcpTools: string[] }>[] = PANELS.map(([id, name, category, appliesTo, mcpTools]) => ({
  id,
  name,
  category,
  data: { appliesTo, mcpTools },
}));
