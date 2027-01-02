import { fontStack, type TextStyle } from "@jamcut/core";
import type { CSSProperties } from "react";

/** A text style as near as the page itself can show it, for the small samples in lists. */
export function sampleStyle(style: Partial<TextStyle>): CSSProperties {
  const { gradient } = style;
  const outline = style.outerStroke?.color ?? style.strokeColor;
  return {
    fontFamily: fontStack(style.fontFamily ?? "Inter"),
    fontWeight: style.fontWeight,
    fontStyle: style.italic ? "italic" : undefined,
    textTransform: style.uppercase ? "uppercase" : undefined,
    color: style.color ?? "#fff",
    ...(gradient ? { backgroundImage: `linear-gradient(${gradient.angle + 90}deg, ${gradient.colors.join(", ")})`, WebkitBackgroundClip: "text", color: "transparent" } : { backgroundColor: style.backgroundColor }),
    // An outline would cover the see-through letters a gradient needs.
    WebkitTextStroke: outline && (!gradient || style.texture?.type === "stars") ? `0.8px ${outline}` : undefined,
    paintOrder: "stroke fill",
    textShadow: gradient ? undefined : style.extraShadows?.[0] ? (style.extraShadows[0].offsetX || style.extraShadows[0].offsetY ? `1.5px 1.5px 0 ${style.extraShadows[0].color}` : `0 0 8px ${style.extraShadows[0].color}`) : style.shadowColor ? `0 0 6px ${style.shadowColor}` : undefined,
  };
}
